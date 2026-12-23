import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  BookOpenText,
  Check,
  Clipboard,
  FileText,
  Info,
  LockKeyhole,
  Scale,
  ShieldCheck,
} from "lucide-react";
import {
  aggregateCalculationRows,
  allocateEqually,
  combineCalculationResults,
  monthsCoveredByPolicy,
  parseBrazilianAmount,
  validateInputs,
} from "@/lib/calculator";
import {
  buildNatureProfile,
  createNatureCriteria,
  deriveLegalRateDataset,
  LEGAL_PERIODS,
  legalRuleSpec,
  NATURE_RULE_CATALOG,
  natureCaveats,
  periodDisplayName,
  refreshDefaultIntervals,
  validateNatureCriteria,
} from "@/lib/legalCriteria";
import { FORMAT_OPTIONS, NATURE_OPTIONS } from "@/lib/natureRules";
import { buildJudicialMinute } from "@/lib/minuta";
import { LegalAiAssistant } from "@/components/legal-ai/LegalAiAssistant";
import { safeCsvLabel } from "@/lib/exportSafety";
import { monthLabel } from "@/lib/spreadsheet";
import { createTjspMarkdownReadBudget, mergeTjspMarkdownDatasets, readTjspMarkdown, TJSP_SELIC_CUMULATIVE_COLUMN, validateTjspMarkdownBatch } from "@/lib/tjspMarkdown";
import { calculateWithTjspSelicMethod } from "@/lib/tjspSelicCalculation";
import type {
  CalculationResult,
  CalculationRow,
  CreditNature,
  LegalPeriodId,
  NatureCriteria,
  ParsedDataset,
  PeriodMapping,
  SeriesFormat,
} from "@/lib/types";

type ValueMode = "single" | "allocated-total" | "installments";
interface CalculationOutcome { result: CalculationResult | null; minute: string; errors: string[]; inputErrors: string[] }

function currency(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function brazilMonth(value: string): string {
  if (!value) return "—";
  const [year, month] = value.slice(0, 7).split("-");
  return `${month}/${year}`;
}

function brazilDate(value: string): string {
  if (!value) return "—";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function csvNumber(value: number, digits = 8): string {
  return value.toFixed(digits).replace(".", ",");
}

function seriesFormatLabel(format: SeriesFormat | "none"): string {
  if (format === "none") return "SELIC única; sem juros em separado";
  return FORMAT_OPTIONS.find((option) => option.value === format)?.label ?? "Formato não identificado";
}

function rateLabel(value: number): string {
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 8 }).format(value * 100)}%`;
}

function indexSeriesColumns(dataset: ParsedDataset | null): string[] {
  if (!dataset) return [];
  return dataset.columns.filter((column, index) => index !== dataset.dateColumn && column !== TJSP_SELIC_CUMULATIVE_COLUMN);
}

function completeMonthsForTerm(startDate: string, endDate: string): string[] {
  try { return monthsCoveredByPolicy(startDate, endDate, "full-months-only"); }
  catch { return []; }
}

function relevantPeriodIds(criteria: NatureCriteria, months: string[]): LegalPeriodId[] {
  return LEGAL_PERIODS.filter(({ id }) => months.some((month) => {
    const range = criteria.periods[id];
    return id === "pre-ec113" ? month <= "2021-12"
      : id === "ec113-original" ? month >= "2022-01" && month <= "2025-09"
      : month >= "2025-10";
  })).map((period) => period.id);
}

function monthStartDate(month: string): string { return month ? `${month}-01` : ""; }
function monthEndDate(month: string): string {
  if (!/^\d{4}-\d{2}$/.test(month)) return "";
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDate = new Date(0);
  lastDate.setUTCHours(0, 0, 0, 0);
  lastDate.setUTCFullYear(year, monthNumber, 0);
  const last = lastDate.getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

function computeCase(args: {
  amount: string;
  valueMode: ValueMode;
  startDate: string;
  endDate: string;
  nature: CreditNature | "";
  criteria: NatureCriteria | null;
  dataset: ParsedDataset | null;
}): CalculationOutcome {
  const { amount, valueMode, startDate, endDate, nature, criteria, dataset } = args;
  const basicErrors = validateInputs(amount, startDate, endDate);
  if (basicErrors.length) return { result: null, minute: "", errors: [], inputErrors: [...new Set(basicErrors)] };
  if (!nature || !criteria) return { result: null, minute: "", errors: ["Selecione a natureza do crédito para exibir seus critérios."], inputErrors: [] };
  if (criteria.nature !== nature) return { result: null, minute: "", errors: ["Os critérios não correspondem à natureza selecionada; selecione novamente a natureza."], inputErrors: [] };
  if (!dataset) return { result: null, minute: "", errors: ["Envie um arquivo MD com a tabela de índices e aguarde a validação. Sem fonte legível, o cálculo fica bloqueado."], inputErrors: [] };

  const criteriaErrors = validateNatureCriteria(criteria, startDate, endDate);
  if (criteriaErrors.length) return { result: null, minute: "", errors: criteriaErrors, inputErrors: [] };

  try {
    const profile = buildNatureProfile(criteria);
    const months = monthsCoveredByPolicy(startDate, endDate, profile.monthPolicy);
    if (!months.length) throw new Error("O período informado não contém competências mensais completas.");
    const totalAmount = parseBrazilianAmount(amount);
    const sourceDataset = deriveLegalRateDataset(dataset, criteria);
    if (valueMode === "single") {
      const calculation = calculateWithTjspSelicMethod({
        originalAmount: totalAmount,
        startDate,
        endDate,
        nature,
        profile,
        dataset: sourceDataset,
      });
      calculation.coverageStart = startDate;
      calculation.coverageEnd = endDate;
      return { result: calculation, minute: buildJudicialMinute(calculation, criteria, "single"), errors: [], inputErrors: [] };
    }

    const allocations = valueMode === "allocated-total" ? allocateEqually(totalAmount, months.length) : months.map(() => totalAmount);
    const entries: Array<{ label: string; result: CalculationResult }> = [];
    const aggregatedRows = new Map<string, CalculationRow>();
    months.forEach((month, index) => {
      const allocatedAmount = allocations[index];
      const nextDate = `${month}-01`;
      const label = `Competência ${monthLabel(month)}`;
      const calculation = calculateWithTjspSelicMethod({
        originalAmount: allocatedAmount,
        startDate: nextDate,
        endDate,
        nature,
        profile,
        dataset: sourceDataset,
      });
      aggregateCalculationRows(aggregatedRows, calculation.rows);
      entries.push({ label, result: { ...calculation, rows: [] } });
    });
    const result = combineCalculationResults(entries, [...aggregatedRows.values()]);
    result.coverageStart = startDate;
    result.coverageEnd = endDate;
    result.originalAmount = valueMode === "allocated-total" ? totalAmount : totalAmount * months.length;
    return { result, minute: buildJudicialMinute(result, criteria, "installments", valueMode === "allocated-total" ? "single" : "installments"), errors: [], inputErrors: [] };
  } catch (error) {
    return { result: null, minute: "", errors: [error instanceof Error ? error.message : "Não foi possível concluir o cálculo."], inputErrors: [] };
  }
}

function makeCsv(result: CalculationResult, nature: CreditNature, valueMode: ValueMode, criteria: NatureCriteria): string {
  const rows: string[][] = [
    ["MEMÓRIA DE CÁLCULO — RASCUNHO DE APOIO; REVISÃO PROFISSIONAL NECESSÁRIA"],
    ["Natureza", NATURE_OPTIONS.find((item) => item.id === nature)?.label ?? nature],
    ["Modo do valor", valueMode === "single" ? "Valor único corrigido como um todo desde a competência inicial" : valueMode === "allocated-total" ? "Valor total rateado igualmente pelas competências do período" : "Valor informado por competência no período consolidado"],
    ["Fonte MD", safeCsvLabel(result.source.fileName)],
    ["Tabela", safeCsvLabel(result.source.sheetName)],
    ["Linha do cabeçalho", String(result.source.headerRow)],
    ["Coluna dos períodos", safeCsvLabel(result.source.dateColumnName)],
    ["Termo inicial geral", brazilDate(result.coverageStart)],
    ["Termo final", brazilDate(result.coverageEnd)],
    ["Fase", "Pré-expedição do requisitório, declarada pelo usuário"],
    ["Valor original total", csvNumber(result.originalAmount)],
    ["Principal corrigido", csvNumber(result.correctedPrincipal)],
    ["Juros", csvNumber(result.interestTotal)],
    ["Outros encargos configurados", csvNumber(result.chargesTotal)],
    ["Total atualizado", csvNumber(result.total)],
    ["Período consolidado", `${result.coverageStart.slice(0, 7)} a ${result.coverageEnd.slice(0, 7)}; ${monthsCoveredByPolicy(result.coverageStart, result.coverageEnd, "full-months-only").length} competências processadas internamente`],
    [],
    ["COMPETÊNCIAS DE ORIGEM — RESULTADOS INDIVIDUAIS"],
    ["Competência", "Valor original", "Principal corrigido", "Juros", "Encargos", "Total atualizado"],
    ...(result.installments?.length ? result.installments.map((item) => [safeCsvLabel(item.label), csvNumber(item.originalAmount), csvNumber(item.correctedPrincipal), csvNumber(item.interestTotal), csvNumber(item.chargesTotal), csvNumber(item.total)]) : [["Valor único", csvNumber(result.originalAmount), csvNumber(result.correctedPrincipal), csvNumber(result.interestTotal), csvNumber(result.chargesTotal), csvNumber(result.total)]]),
    [],
    ["RESUMO MENSAL CONSOLIDADO POR REGIME"],
    ["Agrupamento de competências", "Competência", "Período aplicado", "Índice identificado", "Série da fonte", "Formato", "Variação", "Fator", "Correção do mês", "Principal após correção", "Série/descrição dos juros", "Taxa de juros", "Valor de juros", "Acumulado de juros", "Fundamento normativo", "Ressalva", "Total acumulado"],
    ...result.rows.map((row) => [
      safeCsvLabel(row.installmentLabel ?? "Valor único"), monthLabel(row.month), safeCsvLabel(row.segment), safeCsvLabel(row.correctionIndexLabel), safeCsvLabel(row.correctionSeries),
      seriesFormatLabel(row.correctionFormat), csvNumber(row.correctionRate, 10), csvNumber(row.correctionFactor, 10), csvNumber(row.correctionAmount), csvNumber(row.correctedPrincipal),
      safeCsvLabel(row.interestSourceDescription || row.interestSeries), csvNumber(row.interestRate, 10), csvNumber(row.interestAmount), csvNumber(row.accruedInterest),
      safeCsvLabel(row.normativeBasis), safeCsvLabel(row.interpretationCaveat), csvNumber(row.accumulated),
    ]),
  ];
  return "\uFEFF" + rows.map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
}

function memoryText(result: CalculationResult, nature: CreditNature, valueMode: ValueMode, criteria: NatureCriteria, caveats: string[]): string {
  const summaries = new Map<string, { months: Set<string>; correction: number; interest: number; latestMonth: string; latestAccumulated: number }>();
  for (const row of result.rows) {
    const current = summaries.get(row.segment) ?? { months: new Set<string>(), correction: 0, interest: 0, latestMonth: "", latestAccumulated: 0 };
    current.months.add(row.month);
    current.correction += row.correctionAmount;
    current.interest += row.interestAmount;
    if (row.month > current.latestMonth) {
      current.latestMonth = row.month;
      current.latestAccumulated = row.accumulated;
    } else if (row.month === current.latestMonth) {
      current.latestAccumulated += row.accumulated;
    }
    summaries.set(row.segment, current);
  }
  return [
    "MEMÓRIA DE CÁLCULO — RASCUNHO DE APOIO; CONFERIR COM PROFISSIONAL",
    `Natureza: ${NATURE_OPTIONS.find((item) => item.id === nature)?.label ?? nature}`,
    `Fonte MD: ${result.source.fileName} | tabela ${result.source.sheetName} | competência: ${result.source.dateColumnName}`,
    `Período consolidado: ${brazilMonth(result.coverageStart)} a ${brazilMonth(result.coverageEnd)}; ${monthsCoveredByPolicy(result.coverageStart, result.coverageEnd, "full-months-only").length} competências cobertas. Fase pré-expedição declarada pelo usuário.`,
    valueMode === "single" ? "Premissa do valor: o valor único foi corrigido como um todo, em sequência, desde a competência inicial até a competência final." : valueMode === "allocated-total" ? "Premissa do valor: o valor total foi rateado igualmente entre as competências do período e cada fração foi atualizada desde sua competência até o termo final." : "Premissa do valor: o valor informado por parcela foi aplicado a cada competência do período e atualizado desde sua competência até o termo final.",
    `Política mensal: ${result.policyLabel}`,
    `Arredondamento: ${result.roundingLabel}`,
    `Original agregado: ${currency(result.originalAmount)} | principal corrigido: ${currency(result.correctedPrincipal)} | juros: ${currency(result.interestTotal)} | total: ${currency(result.total)}`,
    ...caveats.map((item) => `Ressalva: ${item}`),
    "",
    "RESUMO CONSOLIDADO POR REGIME",
    ...[...summaries.entries()].map(([segment, summary]) => `${segment}: ${summary.months.size} competências; correção somada ${currency(summary.correction)}; juros somados ${currency(summary.interest)}; último acumulado do regime em ${monthLabel(summary.latestMonth)}: ${currency(summary.latestAccumulated)}.`),
    "",
    "O CSV exportado contém o detalhamento interno por competência para auditoria; esta memória apresenta apenas os totais consolidados por regime.",
    `TOTAL ATUALIZADO: ${currency(result.total)}`,
  ].join("\n");
}

function applyOutcome(outcome: CalculationOutcome, setters: {
  setResult: (value: CalculationResult | null) => void;
  setMinute: (value: string) => void;
  setCalculationErrors: (value: string[]) => void;
  setInputErrors: (value: string[]) => void;
}) {
  setters.setResult(outcome.result);
  setters.setMinute(outcome.minute);
  setters.setCalculationErrors(outcome.errors);
  setters.setInputErrors(outcome.inputErrors);
}

export default function Home() {
  const [amount, setAmount] = useState("");
  const [valueMode, setValueMode] = useState<ValueMode>("single");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [nature, setNature] = useState<CreditNature | "">("");
  const [criteria, setCriteria] = useState<NatureCriteria | null>(null);
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [sourceBusy, setSourceBusy] = useState(false);
  const [sourceMessage, setSourceMessage] = useState("");
  const [sourceError, setSourceError] = useState("");
  const sourceAbortRef = useRef<AbortController | null>(null);
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [minute, setMinute] = useState("");
  const [inputErrors, setInputErrors] = useState<string[]>([]);
  const [calculationErrors, setCalculationErrors] = useState<string[]>([]);
  const [hasCalculated, setHasCalculated] = useState(false);
  const [copiedMemory, setCopiedMemory] = useState(false);
  const [copiedMinute, setCopiedMinute] = useState(false);

  const clearOutcome = () => { setResult(null); setMinute(""); setCalculationErrors([]); };
  const availableColumns = useMemo(() => dataset ? indexSeriesColumns(dataset) : [], [dataset]);
  const derivedDatasetState = useMemo(() => {
    if (!dataset || !criteria) return { dataset: null as ParsedDataset | null, error: "" };
    try { return { dataset: deriveLegalRateDataset(dataset, criteria), error: "" }; }
    catch (error) { return { dataset: null, error: error instanceof Error ? error.message : "Não foi possível derivar a taxa legal da fonte." }; }
  }, [dataset, criteria]);
  const caveats = useMemo(() => result && criteria ? natureCaveats(criteria, result, valueMode === "single" ? 0 : result.installments?.length ?? 0) : [], [result, criteria, valueMode]);
  const completeTermMonths = useMemo(() => completeMonthsForTerm(startDate, endDate), [startDate, endDate]);
  const visiblePeriods = criteria ? relevantPeriodIds(criteria, completeTermMonths) : [];

  useEffect(() => () => {
    sourceAbortRef.current?.abort();
    sourceAbortRef.current = null;
  }, []);

  useEffect(() => {
    if (!criteria || !startDate || !endDate) return;
    setCriteria((current) => current ? refreshDefaultIntervals(current, startDate, endDate) : current);
  }, [startDate, endDate]);

  useEffect(() => {
    if (!dataset || !criteria) return;
    setCriteria((current) => {
      if (!current) return current;
      let changed = false;
      const periods = { ...current.periods };
      const desired: Array<{ periodId: "pre-ec113" | "post-ec136"; pattern: RegExp }> = [
        { periodId: "pre-ec113", pattern: /^IPCA-E\\s*[—-]\\s*variação mensal/i },
        { periodId: "post-ec136", pattern: /^IPCA\\s*[—-]\\s*variação mensal/i },
      ];
      for (const { periodId, pattern } of desired) {
        const correctionColumn = dataset.columns.find((column) => pattern.test(column));
        if (!correctionColumn) continue;
        const mapping = periods[periodId];
        if (!mapping.correctionColumn || mapping.correctionColumn === correctionColumn) {
          if (mapping.correctionColumn !== correctionColumn || mapping.correctionFormat !== "monthly-percent") {
            periods[periodId] = { ...mapping, correctionColumn, correctionFormat: "monthly-percent" };
            changed = true;
          }
        }
      }
      return changed ? { ...current, periods } : current;
    });
  }, [dataset, criteria?.nature]);

  useEffect(() => {
    if (!dataset || !criteria) return;
    const selicColumn = dataset.columns.find((column) => column === "SELIC — variação mensal (%)") ?? dataset.columns.find((column) => /SELIC/i.test(column) && column !== TJSP_SELIC_CUMULATIVE_COLUMN);
    if (!selicColumn) return;
    setCriteria((current) => {
      if (!current) return current;
      let changed = false;
      const periods = { ...current.periods };
      for (const periodId of ["pre-ec113", "ec113-original", "post-ec136"] as const) {
        const spec = legalRuleSpec(current, periodId);
        const mapping = periods[periodId];
        const isUniqueSelic = spec.indexLabel.includes("SELIC única");
        const usesSelicForCorrection = periodId === "ec113-original" || isUniqueSelic;
        const usesSelicForLegalRate = periodId === "post-ec136" && spec.interestKind === "legal";
        const next = { ...mapping };
        if (usesSelicForCorrection) {
          if (!next.correctionColumn) next.correctionColumn = selicColumn;
          if (!next.correctionFormat) next.correctionFormat = "monthly-percent";
        }
        if (usesSelicForLegalRate) {
          if (!next.selicColumn) next.selicColumn = selicColumn;
          if (!next.selicFormat) next.selicFormat = "monthly-percent";
        }
        if (next.correctionColumn !== mapping.correctionColumn || next.correctionFormat !== mapping.correctionFormat || next.selicColumn !== mapping.selicColumn || next.selicFormat !== mapping.selicFormat) {
          periods[periodId] = next;
          changed = true;
        }
      }
      return changed ? { ...current, periods } : current;
    });
  }, [dataset, criteria?.nature]);

  useEffect(() => {
    if (!hasCalculated) return;
    const outcome = computeCase({ amount, valueMode, startDate, endDate, nature, criteria, dataset: derivedDatasetState.dataset });
    applyOutcome(outcome, { setResult, setMinute, setCalculationErrors, setInputErrors });
    if (derivedDatasetState.error) {
      setResult(null);
      setMinute("");
      setCalculationErrors([derivedDatasetState.error]);
    }
  }, [hasCalculated, amount, valueMode, startDate, endDate, nature, criteria, derivedDatasetState]);

  const invalidateForInput = () => { clearOutcome(); setInputErrors([]); };
  const changeNature = (value: string) => {
    clearOutcome();
    setInputErrors([]);
    setHasCalculated(false);
    if (value === "") { setNature(""); setCriteria(null); return; }
    const selected = value as CreditNature;
    setNature(selected);
    setCriteria(createNatureCriteria(selected, startDate, endDate));
  };

  const updateCriteria = (patch: Partial<NatureCriteria>) => {
    setCriteria((current) => current ? { ...current, ...patch } : current);
    invalidateForInput();
  };
  const updatePeriod = (period: LegalPeriodId, patch: Partial<PeriodMapping>) => {
    setCriteria((current) => current ? { ...current, periods: { ...current.periods, [period]: { ...current.periods[period], ...patch } } } : current);
    invalidateForInput();
  };
  const changeValueMode = (value: ValueMode) => {
    invalidateForInput();
    setValueMode(value);
  };

  const loadSource = async (fileList: File[] | null) => {
    sourceAbortRef.current?.abort();
    sourceAbortRef.current = null;
    setSourceBusy(false);
    setSourceError("");
    setSourceMessage("");
    setDataset(null);
    clearOutcome();
    setHasCalculated(false);
    const files = fileList ?? [];
    if (!files.length) return;
    try {
      validateTjspMarkdownBatch(files);
    } catch (error) {
      setSourceError(error instanceof Error ? error.message : "Seleção de arquivos MD inválida.");
      return;
    }
    const controller = new AbortController();
    sourceAbortRef.current = controller;
    setSourceBusy(true);
    try {
      const parsedFiles: ParsedDataset[] = [];
      const budget = createTjspMarkdownReadBudget();
      for (const file of files) {
        if (controller.signal.aborted) throw new Error("Leitura dos arquivos MD cancelada pelo usuário.");
        parsedFiles.push(await readTjspMarkdown(file, { signal: controller.signal, budget }));
      }
      if (controller.signal.aborted) return;
      const parsed = mergeTjspMarkdownDatasets(parsedFiles);
      setDataset(parsed);
      setSourceMessage(`${parsedFiles.length} arquivo(s) MD validado(s) e ${parsed.records.length.toLocaleString("pt-BR")} competências consolidadas. Séries com valores conflitantes foram recusadas.`);
    } catch (error) {
      if (!controller.signal.aborted) setSourceError(error instanceof Error ? error.message : "Não foi possível interpretar os arquivos MD.");
    } finally {
      if (sourceAbortRef.current === controller) {
        sourceAbortRef.current = null;
        setSourceBusy(false);
      }
    }
  };

  const cancelSourceLoad = () => {
    const controller = sourceAbortRef.current;
    if (!controller) return;
    controller.abort();
    sourceAbortRef.current = null;
    setSourceBusy(false);
    setSourceError("Leitura dos arquivos MD cancelada. Nenhum conjunto parcial foi carregado.");
  };

  const runCalculation = () => {
    setHasCalculated(true);
    const outcome = computeCase({ amount, valueMode, startDate, endDate, nature, criteria, dataset: derivedDatasetState.dataset });
    applyOutcome(outcome, { setResult, setMinute, setCalculationErrors, setInputErrors });
    if (derivedDatasetState.error) {
      setResult(null);
      setMinute("");
      setCalculationErrors([derivedDatasetState.error]);
    }
  };

  const copyText = async (text: string, mode: "memory" | "minute") => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const node = document.createElement("textarea");
      node.value = text;
      node.style.position = "fixed";
      node.style.opacity = "0";
      document.body.appendChild(node);
      node.select();
      document.execCommand("copy");
      node.remove();
    }
    if (mode === "memory") {
      setCopiedMemory(true);
      window.setTimeout(() => setCopiedMemory(false), 1600);
    } else {
      setCopiedMinute(true);
      window.setTimeout(() => setCopiedMinute(false), 1600);
    }
  };

  const downloadMemory = () => {
    if (!result || !nature || !criteria) return;
    const content = makeCsv(result, nature, valueMode, criteria);
    const objectUrl = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = "memoria-cumprimento-tjsp.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  };

  const periods = criteria ? visiblePeriods : [];
  const criteriaErrors = criteria && startDate && endDate && validateInputs(valueMode !== "installments" ? amount : "1", startDate, endDate).length === 0
    ? validateNatureCriteria(criteria, startDate, endDate)
    : [];
  const columnOptions = indexSeriesColumns(dataset);
  const natureTitle = nature ? NATURE_RULE_CATALOG[nature].title : "";
  const readOnlySummary = result && nature && criteria
    ? memoryText(result, nature, valueMode, criteria, caveats)
    : "";

  return (
    <main className="app-shell revised-shell">
      <header className="topbar">
        <a className="brand" href="#inicio" aria-label="Conta Pública — início">
          <span className="brand-mark"><Scale size={20} strokeWidth={1.7} /></span>
          <span><b>Conta Pública</b><small>CUMPRIMENTO DE SENTENÇA</small></span>
        </a>
        <div className="topbar-right"><span className="topbar-label">Ferramenta independente · TJSP</span><span className="local-badge"><LockKeyhole size={13} /> Seus dados ficam no navegador</span></div>
      </header>

      <section className="single-workbench" id="inicio" aria-labelledby="page-heading">
        <div className="intro revised-intro">
          <div className="intro-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> FAZENDA PÚBLICA · ANTES DO REQUISITÓRIO</div>
            <h1 id="page-heading">Atualize valores<br /><em>com clareza.</em></h1>
            <p>Informe o período mensal, escolha como informar o valor, envie a tabela do TJSP e confira os critérios antes de calcular.</p>
          </div>
          <div className="intro-aside"><span className="aside-number">01</span><span>O cálculo só começa quando a tabela puder ser lida.</span><BookOpenText size={20} /></div>
        </div>

        <div className="notice-strip" role="note">
          <Info size={17} />
          <p><strong>A tabela enviada será a fonte dos índices.</strong> Até 12/2021: IPCA-E para correção e juros separados conforme a natureza do débito, pelos critérios do Tema 905/STJ. De 01/2022 a 09/2025: SELIC única. Desde 10/2025: IPCA mensal para correção e SELIC menos IPCA para juros.</p>
        </div>

        <div className="single-form">
          <div className="section-heading"><div><span className="step-label">DADOS DA CONTA</span><h2>Comece pelos dados do cálculo</h2></div><span className="required-label">5 informações principais</span></div>

          <div className="core-grid">
            <label className="field-block">
              <span>Competência inicial <i>obrigatória</i></span>
              <input type="month" value={startDate.slice(0, 7)} onChange={(event) => { setStartDate(monthStartDate(event.target.value)); invalidateForInput(); }} />
              <small>O mês inicial é incluído integralmente no cálculo.</small>
            </label>
            <label className="field-block">
              <span>Competência final <i>obrigatória</i></span>
              <input type="month" value={endDate.slice(0, 7)} onChange={(event) => { setEndDate(monthEndDate(event.target.value)); invalidateForInput(); }} />
              <small>O mês final também é incluído integralmente no cálculo.</small>
            </label>
            <div className="field-block value-block">
              <span>Valor <i>obrigatório</i></span>
              <div className="mode-switch" role="group" aria-label="Modo de informar valor">
                <button type="button" className={valueMode === "single" ? "active" : ""} aria-pressed={valueMode === "single"} onClick={() => changeValueMode("single")}>Valor único</button>
                <button type="button" className={valueMode === "allocated-total" ? "active" : ""} aria-pressed={valueMode === "allocated-total"} onClick={() => changeValueMode("allocated-total")}>Total rateado entre parcelas</button>
                <button type="button" className={valueMode === "installments" ? "active" : ""} aria-pressed={valueMode === "installments"} onClick={() => changeValueMode("installments")}>Valor por parcela</button>
              </div>
              <div className="currency-input"><span>R$</span><input value={amount} onChange={(event) => { setAmount(event.target.value); invalidateForInput(); }} inputMode="decimal" placeholder="0,00" aria-label={valueMode === "installments" ? "Valor de cada parcela em reais" : "Valor total em reais"} /></div>
              <small>{valueMode === "single" ? "O valor será corrigido como um todo, em sequência, desde a competência inicial até a final." : valueMode === "allocated-total" ? "O valor total será dividido igualmente entre as competências; cada parcela será atualizada desde seu próprio mês." : "O valor informado será considerado em cada competência do período; cada parcela será atualizada desde seu próprio mês até o termo final."} Informe o período nos campos de competência inicial e final.</small>
            </div>
            <label className="field-block nature-select-block">
              <span>Natureza do crédito <i>obrigatória</i></span>
              <select value={nature} onChange={(event) => changeNature(event.target.value)}>
                <option value="">Selecione a natureza</option>
                {NATURE_OPTIONS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}
              </select>
              <small>Depois da escolha, mostraremos apenas os critérios dessa natureza.</small>
            </label>
          </div>

          <div className="source-strip">
            <div className="source-title"><span className="priority-mark">TJSP</span><div><b>Envie a tabela de correção monetária</b><small>Escolha o arquivo Markdown (.md). A leitura acontece no seu navegador.</small></div></div>
            <div className="source-link-row">
              <label className="field-block link-field"><span>Arquivo MD da tabela</span><input type="file" accept=".md,text/markdown,text/plain" multiple aria-label="Arquivos Markdown das tabelas do TJSP" onChange={(event) => { const files = Array.from(event.target.files ?? []) as File[]; event.target.value = ""; void loadSource(files); }} disabled={sourceBusy} /></label>
              <span className="secondary-action load-button" aria-live="polite">{sourceBusy ? "Lendo arquivos MD…" : dataset ? "MD conferido" : "Escolha arquivos MD"}</span>{sourceBusy && <button className="secondary-action" type="button" onClick={cancelSourceLoad}>Cancelar leitura</button>}
            </div>
            <small className="source-help">Envie somente arquivos Markdown (.md), com uma tabela contendo a coluna Competência e as colunas dos índices. São aceitos até 5 arquivos, com no máximo 20 MB por arquivo e 50 MB no total. Outros formatos, inclusive PDF, DOCX e imagens, são rejeitados.</small>
            {sourceMessage && <p className="success-message"><Check size={15} />{sourceMessage}</p>}
            {sourceError && <div className="error-box" role="alert"><AlertCircle size={16} /><p>{sourceError}</p></div>}
            {dataset && <div className="dataset-summary"><span><b>{dataset.records.length.toLocaleString("pt-BR")}</b> competências</span><span>{dataset.fileName}</span><span>{dataset.sheetName} · {availableColumns.join(" · ")}</span></div>}
            {dataset?.warnings.map((warning) => <p className="data-warning" key={warning}><Info size={14} />{warning}</p>)}
            {dataset && <div className="source-caveat">Cada tabela é lida de acordo com seu formato. Na SELIC única, usamos as diferenças entre acumulados consecutivos, sem capitalizar as variações mensais; a rotina encadeia esse regime com os períodos anteriores e posteriores. A série combinada IPCA + juros não é modificada. Antes de calcular, confira a fonte original e veja se todas as competências e séries necessárias estão cobertas.</div>}
          </div>

          {nature && criteria && <div className="nature-criteria" aria-labelledby="criteria-heading">
            <div className="section-heading criteria-heading"><div><span className="step-label">CRITÉRIOS DE {natureTitle.toUpperCase()}</span><h2 id="criteria-heading">Confira as regras aplicáveis</h2></div><span className="required-label">Critérios jurídicos</span></div>
            <p className="nature-summary">{NATURE_RULE_CATALOG[nature].preSummary} <b>Redação original da EC 113:</b> {NATURE_RULE_CATALOG[nature].middleSummary} <b>Após EC 136/2025, antes do requisitório:</b> {NATURE_RULE_CATALOG[nature].postSummary}</p>
            <div className="bounded-grid">
              <label className="field-block"><span>Fase do requisitório <i>obrigatória</i></span><select value={criteria.requisitionPhase} onChange={(event) => updateCriteria({ requisitionPhase: event.target.value as NatureCriteria["requisitionPhase"] })}><option value="">Selecione</option><option value="pre-requisition">O requisitório ainda não foi expedido</option><option value="requisition-issued">O requisitório já foi expedido</option></select><small>Se o requisitório já tiver sido expedido, o cálculo e a minuta ficarão bloqueados.</small></label>
            </div>
            <div className="source-caveat fixed-conventions" role="note"><b>Como o sistema faz a conta:</b> entram apenas os meses completos entre as datas informadas. Meses parciais no início ou no fim ficam de fora, sem divisão por dia. A precisão é mantida durante todo o cálculo, e o arredondamento para centavos só aparece no resultado. Se não houver nenhum mês completo, não será possível calcular.</div>



            <div className="period-list">
              {periods.map((periodId) => {
                const mapping = criteria.periods[periodId];
                const spec = legalRuleSpec(criteria, periodId);
                const required = visiblePeriods.includes(periodId);
                const columns = columnOptions;
                const chooseMapping = (patch: Partial<PeriodMapping>) => updatePeriod(periodId, patch);
                const needsManualInterest = spec.interestKind === "series";
                const isUniqueSelic = spec.indexLabel.includes("SELIC única");
                return <article className={`period-card ${!required ? "period-outside" : ""}`} key={periodId}>
                  <div className="period-card-heading"><span className="period-dot" /><div><h3>{periodDisplayName(periodId)}</h3><p>{spec.available ? spec.indexLabel : "Sem regra automática disponível; cálculo bloqueado"}</p></div><span className={`period-status ${required ? "required" : "optional"}`}>{required ? "No período informado" : "Ajustável"}</span></div>
                  {!spec.available && <div className="error-box period-blocker"><AlertCircle size={16} /><p>{spec.caveat}</p></div>}
                  <p className="norm-basis"><b>Fundamento e premissa adotada:</b> {spec.normativeBasis}</p>
                  {spec.caveat && <p className="criteria-caveat"><Info size={14} />{spec.caveat}</p>}
                  {spec.available && <>
                    <div className="series-grid">
                      <label className="field-block"><span>{isUniqueSelic ? "Coluna da SELIC única" : spec.indexLabel.includes("IPCA/IBGE") ? "Coluna de IPCA mensal (não IPCA-E)" : spec.indexLabel.includes("IPCA-E") ? "Coluna IPCA-E" : "Coluna da correção"}</span><select value={mapping.correctionColumn} onChange={(event) => chooseMapping({ correctionColumn: event.target.value })} disabled={!dataset}><option value="">{dataset ? "Selecione série detectada" : "Envie o MD primeiro"}</option>{columns.map((column, index) => <option key={`${column}-${index}`} value={column}>{column}</option>)}</select></label>
                      <label className="field-block"><span>Formato da série</span><select value={mapping.correctionFormat} onChange={(event) => chooseMapping({ correctionFormat: event.target.value as SeriesFormat })}><option value="">Selecione como ler os valores</option>{FORMAT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select><small>O nome da coluna, sozinho, não define como os números serão interpretados.</small></label>
                    </div>
                    {spec.interestKind === "legal" && <div className="series-grid legal-rate-grid">
                      <div className="legal-rate-note"><b>Como chegamos à taxa legal:</b> calculamos a taxa de juros pela diferença entre a SELIC mensal e o IPCA mensal. A SELIC integral não é aplicada junto com o IPCA. A incidência e a base dos juros devem ser selecionadas; o aplicativo não presume esses parâmetros.</div>
                      <label className="field-block"><span>Coluna SELIC para derivação</span><select value={mapping.selicColumn} onChange={(event) => chooseMapping({ selicColumn: event.target.value })} disabled={!dataset}><option value="">Envie o MD primeiro</option>{columns.map((column, index) => <option value={column} key={`${column}-${index}`}>{column}</option>)}</select></label>
                      <label className="field-block"><span>Formato mensal da SELIC</span><select value={mapping.selicFormat} onChange={(event) => chooseMapping({ selicFormat: event.target.value as SeriesFormat })}><option value="">Selecione</option>{FORMAT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                      <label className="field-block"><span>Incidência dos juros</span><select value={mapping.interestMethod} onChange={(event) => chooseMapping({ interestMethod: event.target.value as PeriodMapping["interestMethod"] })}><option value="">Selecione</option><option value="simple">Simples</option><option value="compound">Compostos</option></select></label>
                      <label className="field-block"><span>Base dos juros</span><select value={mapping.interestBase} onChange={(event) => chooseMapping({ interestBase: event.target.value as PeriodMapping["interestBase"] })}><option value="">Selecione</option><option value="original">Valor original</option><option value="corrected">Principal corrigido</option></select></label>
                    </div>}
                    {needsManualInterest && <div className="interest-controls">
                      <div className="rule-label"><b>Juros do período</b><small>Selecione separadamente a série de juros de mora correspondente à natureza do débito, conforme o Tema 905/STJ.</small></div>
                      <div className="series-grid">
                        <label className="field-block"><span>Regra de juros</span><select value={mapping.interestFormat} onChange={(event) => chooseMapping({ interestFormat: event.target.value as PeriodMapping["interestFormat"], interestColumn: event.target.value === "none" ? "" : mapping.interestColumn })}><option value="">Selecione</option>{FORMAT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                        {mapping.interestFormat && mapping.interestFormat !== "none" && <label className="field-block"><span>Coluna de juros</span><select value={mapping.interestColumn} onChange={(event) => chooseMapping({ interestColumn: event.target.value })} disabled={!dataset}><option value="">Selecione série</option>{columns.map((column, index) => <option value={column} key={`${column}-${index}`}>{column}</option>)}</select></label>}
                      </div>
                      {mapping.interestFormat && mapping.interestFormat !== "none" && <div className="series-grid interest-detail-grid">
                        <label className="field-block"><span>Incidência</span><select value={mapping.interestMethod} onChange={(event) => chooseMapping({ interestMethod: event.target.value as PeriodMapping["interestMethod"] })}><option value="">Selecione</option><option value="simple">Simples</option><option value="compound">Compostos</option></select></label>
                        <label className="field-block"><span>Base</span><select value={mapping.interestBase} onChange={(event) => chooseMapping({ interestBase: event.target.value as PeriodMapping["interestBase"] })}><option value="">Selecione</option><option value="original">Valor original</option><option value="corrected">Principal corrigido</option></select></label>
                      </div>}
                    </div>}
                  </>}
                </article>;
              })}
            </div>

            {NATURE_RULE_CATALOG[nature].caveats.map((caveat) => <p className="criteria-caveat nature-caveat" key={caveat}><Info size={14} />{caveat}</p>)}
            {dataset && sourceMessage && <p className="profile-footnote"><Info size={15} />A leitura automática exige uma tabela Markdown com competências e séries identificadas. Antes de calcular, compare a série, o período coberto e os valores com a fonte original.</p>}
          </div>}

          {nature && criteriaErrors.length > 0 && !hasCalculated && <div className="error-box criteria-errors" role="alert"><AlertCircle size={16} /><div><b>Revise os critérios abaixo antes de calcular.</b>{criteriaErrors.map((error) => <p key={error}>{error}</p>)}</div></div>}
          {inputErrors.length > 0 && <div className="error-box" role="alert"><AlertCircle size={16} /><div>{inputErrors.map((error) => <p key={error}>{error}</p>)}</div></div>}
          {calculationErrors.length > 0 && <div className="error-box calculation-error" role="alert"><AlertCircle size={16} /><div>{calculationErrors.map((error) => <p key={error}>{error}</p>)}</div></div>}

          <div className="calculation-actions">
            <button className="primary-action" type="button" onClick={runCalculation}><span>Calcular e preparar a minuta</span><span aria-hidden="true">→</span></button>
            <p className="quiet-note"><ShieldCheck size={15} /> A leitura dos arquivos MD e o cálculo ocorrem no navegador. Se acionada, a microIA recebe apenas um resumo do cálculo e a base jurídica no serviço local deste computador. O cálculo não é feito depois da expedição do requisitório.</p>
          </div>

          {result && nature && criteria && <div className="result-section revised-results" aria-live="polite" aria-labelledby="result-heading">
            <div className="result-header"><div><span className="step-label">MEMÓRIA E RESUMO</span><h2 id="result-heading">Confira o resultado</h2><p>{natureTitle} · {brazilMonth(result.coverageStart)} a {brazilMonth(result.coverageEnd)} · antes da expedição</p></div>
              <div className="result-actions"><button className="secondary-action" type="button" onClick={() => void copyText(readOnlySummary, "memory")}><Clipboard size={15} />{copiedMemory ? "Copiado" : "Copiar memória"}</button><button className="secondary-action" type="button" onClick={downloadMemory}><ArrowDownToLine size={15} />Exportar CSV</button></div>
            </div>
            <div className="result-summary"><div className="result-stat"><span>Valor original</span><b>{currency(result.originalAmount)}</b></div><div className="result-stat"><span>Principal corrigido</span><b>{currency(result.correctedPrincipal)}</b></div><div className="result-stat"><span>Juros</span><b>{currency(result.interestTotal)}</b></div><div className="result-stat total-stat"><span>Valor atualizado</span><b>{currency(result.total)}</b></div></div>
            <div className="installment-summary"><b>Período consolidado</b><span>{brazilMonth(startDate)} a {brazilMonth(endDate)} · {monthsCoveredByPolicy(startDate, endDate, "full-months-only").length} competências</span><span>{valueMode === "single" ? `${currency(parseBrazilianAmount(amount))} de valor único corrigido desde a competência inicial` : valueMode === "allocated-total" ? `${currency(parseBrazilianAmount(amount))} de valor total · ${currency(parseBrazilianAmount(amount) / monthsCoveredByPolicy(startDate, endDate, "full-months-only").length)} rateados por competência` : `${currency(parseBrazilianAmount(amount))} por competência · ${currency(result.originalAmount)} de valor original total`}</span><small>{valueMode === "single" ? "O principal percorre o período em sequência, competência a competência." : "O motor desagrega e calcula cada competência de origem; a interface apresenta o bloco consolidado do período."}</small></div>
            {caveats.map((caveat) => <p className="criteria-caveat" key={caveat}><Info size={14} />{caveat}</p>)}
            
            <p className="calculation-policy"><Info size={14} />{result.policyLabel} {result.roundingLabel}</p>
            <p className="source-audit"><FileText size={14} />Fonte MD: {result.source.fileName} · tabela {result.source.sheetName} · coluna de períodos {result.source.dateColumnName}.</p>

            <div className="minute-area"><div className="minute-heading"><div><span className="step-label">TEXTO FUNDAMENTADO</span><h3>Minuta pronta para sua revisão</h3></div><button className="secondary-action" type="button" onClick={() => void copyText(minute, "minute")}><Clipboard size={15} />{copiedMinute ? "Copiado" : "Copiar minuta"}</button></div><div className="minute-text" role="region" aria-label="Fragmento de minuta fundamentada" tabIndex={0}>{minute}</div><p className="discreet-disclaimer"><ShieldCheck size={15} />Este texto é um rascunho de apoio, não uma decisão judicial ou um ato oficial. Antes de usar, confira o título, as normas e o resultado com um profissional.</p></div>
            <LegalAiAssistant result={result} nature={nature} />
          </div>}

          <details className="source-details">
            <summary><BookOpenText size={15} /> Entenda as fontes e os limites</summary>
            <div className="source-detail-content">
              <p><b>Critérios temporais fixos:</b> até 12/2021, IPCA-E para correção e juros separados conforme a natureza do débito e o Tema 905/STJ; de 01/2022 a 09/2025, SELIC única; a partir de 10/2025, IPCA mensal para correção e juros SELIC − IPCA, antes da expedição do requisitório.</p>
              <p>Somente arquivos MD (.md) são aceitos. A tabela Markdown deve conter uma coluna Competência e colunas identificadas para IPCA, IPCA-E e/ou SELIC. Arquivos PDF e quaisquer outros formatos são rejeitados. A série combinada IPCA + juros não é alterada nem utilizada como substituta das séries independentes.</p>
              <p>A partir da competência 10/2025, o sistema usa a mesma série IPCA mensal para a correção e para a subtração SELIC − IPCA que determina os juros. Esse critério é aplicado a todas as naturezas. As competências 12/2021 e 09/2025 permanecem automaticamente no regime anterior à respectiva alteração constitucional.</p>
              <p>O cálculo e a minuta não serão gerados se faltar uma taxa, um período, uma série identificável ou a cobertura completa dos meses; também ficam bloqueados quando não houver regra disponível para a natureza ou quando o requisitório já tiver sido expedido. O sistema não inventa fatos, nomes de partes ou números de processo.</p>
            </div>
          </details>
          <p className="final-disclaimer"><ShieldCheck size={15} />Esta é uma ferramenta de apoio. Peça a um profissional habilitado para conferir o resultado e a minuta antes de usá-los.</p>
        </div>
      </section>
    </main>
  );
}
