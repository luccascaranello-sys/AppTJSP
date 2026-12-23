import { LEGAL_PERIODS, NATURE_RULE_CATALOG, natureCaveats, periodDisplayName } from "./legalCriteria";
import { FORMAT_OPTIONS } from "./natureRules";
import type { CalculationResult, CalculationRow, LegalPeriodId, NatureCriteria, SeriesFormat } from "./types";

export type MinutaValueMode = "single" | "installments";

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function money(value: number): string {
  return BRL.format(value);
}

function datePtBr(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function formatLabel(format: SeriesFormat | "none" | ""): string {
  if (format === "none") return "sem série separada";
  return FORMAT_OPTIONS.find((option) => option.value === format)?.label ?? (format || "formato não informado");
}

function formatMethod(method: CalculationRow["interestMethod"]): string {
  return method === "compound" ? "juros compostos" : "juros simples";
}

function formatBase(base: CalculationRow["interestBase"]): string {
  return base === "corrected" ? "principal corrigido" : "valor original";
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function rangeId(criteria: NatureCriteria, month: string): LegalPeriodId | null {
  const matches = LEGAL_PERIODS.filter(({ id }) => {
    const range = criteria.periods[id];
    return Boolean(range.fromMonth && range.toMonth && range.fromMonth <= month && month <= range.toMonth);
  });
  return matches.length === 1 ? matches[0].id : null;
}

function methodology(format: SeriesFormat | "none" | ""): string {
  if (format === "none") return "não há série de juros separada neste período";
  return (FORMAT_OPTIONS.find((option) => option.value === format)?.description ?? "metodologia não informada nos metadados").replace(/\.$/, "");
}

function periodSection(id: LegalPeriodId | null, rows: CalculationRow[], criteria: NatureCriteria): string {
  const months = rows.map((row) => row.month).sort();
  const from = months[0] ?? "não informado";
  const to = months.at(-1) ?? from;
  const heading = id ? periodDisplayName(id) : `Faixa efetivamente calculada — ${unique(rows.map((row) => row.segment)).join(" / ") || "sem rótulo de regra"}`;
  const correctionDetails = unique(rows.map((row) => `${row.correctionIndexLabel || "Rótulo não informado"}; coluna/série “${row.correctionSeries || "não informada"}”; formato ${formatLabel(row.correctionFormat)}; metodologia: ${methodology(row.correctionFormat)}.`));
  const interests = rows.filter((row) => row.interestFormat !== "none");
  const interestTotal = rows.reduce((sum, row) => sum + row.interestAmount, 0);
  const interestLines = interests.length
    ? unique(interests.map((row) => {
      const source = row.interestSourceDescription || row.interestSeries || "fonte não informada";
      return `Série/coluna: “${row.interestSeries || "não informada"}”; formato ${formatLabel(row.interestFormat)}; fonte: ${source}; metodologia: ${methodology(row.interestFormat)}; método/base: ${formatMethod(row.interestMethod)} sobre ${formatBase(row.interestBase)}.`;
    }))
    : ["Não foram aplicados juros separados; a linha do cálculo declara: " + unique(rows.map((row) => row.interestSeries || "sem juros declarado")).join(" / ") + ". Método/base: não se aplicam a juros separados."];

  const chargeGroups = new Map<string, { series: string; format: SeriesFormat; method: CalculationRow["interestMethod"]; base: CalculationRow["interestBase"]; sourceAmount: number }>();
  rows.forEach((row) => row.charges.forEach((charge) => {
    const key = [charge.series, charge.format, charge.method, charge.base].join("\u001f");
    const existing = chargeGroups.get(key);
    if (existing) existing.sourceAmount += charge.amount;
    else chargeGroups.set(key, { series: charge.series, format: charge.format, method: charge.method, base: charge.base, sourceAmount: charge.amount });
  }));
  const chargeLines = [...chargeGroups.values()].map((charge) => `Série/coluna “${charge.series}”; formato ${formatLabel(charge.format)}; metodologia: ${methodology(charge.format)}; método/base: ${formatMethod(charge.method)} sobre ${formatBase(charge.base)}; total apurado na faixa: ${money(charge.sourceAmount)}.`);

  const bases = unique(rows.map((row) => row.normativeBasis));
  const caveats = unique(rows.map((row) => row.interpretationCaveat));
  const mappingId = id;
  const mapping = mappingId ? criteria.periods[mappingId] : undefined;
  const rateSource = mapping?.selicColumn
    ? `Série SELIC selecionada para derivação: coluna “${mapping.selicColumn}” (formato ${formatLabel(mapping.selicFormat)}).`
    : "";
  const interestSourceLines = unique([...interestLines, ...(rateSource ? [rateSource] : [])]);

  return [
    `#### ${heading}`,
    `Competências efetivamente presentes no resultado: ${from} a ${to}.`,
    `Correção monetária — ${correctionDetails.join(" ")}`,
    `Juros efetivamente apurados nesta faixa: ${money(interestTotal)}. ${interestSourceLines.join(" ")}`,
    `Encargos adicionais efetivamente apurados: ${chargeLines.length ? chargeLines.join(" ") : "nenhum encargo adicional consta nas linhas do resultado."}`,
    `Fundamento normativo registrado para a regra: ${bases.length ? bases.join(" ") : "não informado nos metadados da linha de cálculo."}`,
    `Ressalva da regra: ${caveats.length ? caveats.join(" ") : "nenhuma ressalva informada nos metadados da linha de cálculo."}`,
  ].join("\n");
}

/** Gera um fragmento de apoio a partir exclusivamente do resultado e dos metadados informados. */
export function buildJudicialMinute(result: CalculationResult, criteria: NatureCriteria, mode: MinutaValueMode, allocationMode: MinutaValueMode = mode): string {
  const nature = NATURE_RULE_CATALOG[criteria.nature];
  const sections = new Map<LegalPeriodId | null, CalculationRow[]>();
  result.rows.forEach((row) => {
    const id = rangeId(criteria, row.month);
    const rows = sections.get(id) ?? [];
    rows.push(row);
    sections.set(id, rows);
  });
  const orderedSections: Array<[LegalPeriodId | null, CalculationRow[]]> = [
    ...LEGAL_PERIODS.flatMap(({ id }) => sections.has(id) ? [[id, sections.get(id)!] as [LegalPeriodId, CalculationRow[]]] : []),
    ...(sections.has(null) ? [[null, sections.get(null)!] as [null, CalculationRow[]]] : []),
  ];
  const periodText = orderedSections.length
    ? orderedSections.map(([id, rows]) => periodSection(id, rows, criteria)).join("\n\n")
    : "Nenhuma linha mensal consta no resultado recebido.";
  const criteriaText = "Faixas temporais fixas aplicadas automaticamente conforme as competências de corte definidas no sistema.";
  const source = result.source;
  const monthPtBr = (date: string) => {
    const [year, month] = date.slice(0, 7).split("-");
    return `${month}/${year}`;
  };
  const terms = mode === "installments"
    ? `Período consolidado: ${monthPtBr(result.coverageStart)} a ${monthPtBr(result.coverageEnd)}; ${result.installments?.length ?? 0} competências incluídas. Valor original agregado informado: ${money(result.originalAmount)}.`
    : `Termo inicial: ${datePtBr(result.coverageStart)}; termo final: ${datePtBr(result.coverageEnd)}.`;
  const installmentPremise = mode === "installments"
    ? allocationMode === "single"
      ? "Premissa de cálculo: o valor total informado foi rateado igualmente entre as competências do período; cada fração foi atualizada desde a competência correspondente até o termo final. Os resultados foram consolidados para apresentação."
      : "Premissa de cálculo: o valor informado por parcela foi aplicado a cada competência do período; cada parcela foi atualizada desde a competência correspondente até o termo final. Os resultados foram consolidados para apresentação."
    : "Premissa de cálculo: o valor único foi atualizado como um todo, em sequência, desde a competência inicial até a competência final.";
  const transitionLines = ([
    ["2021-12", "pre-ec113"],
    ["2025-09", "ec113-original"],
  ] as const).flatMap(([month, periodId]) => {
    if (!result.rows.some((row) => row.month === month)) return [];
    return [`${month}: competência mensal atribuída automaticamente a “${periodDisplayName(periodId)}”, sem rateio diário.`];
  });
  const caveats = natureCaveats(criteria, result, mode === "installments" ? (result.installments?.length ?? 0) : 0);
  const caveatText = unique(caveats).map((caveat) => `- ${caveat}`).join("\n");

  return [
    "### Rascunho de apoio — fragmento de fundamentação (pronto para copiar e revisar)",
    "Este texto é rascunho de apoio, não constitui decisão judicial nem ato oficial; deve ser conferido e adaptado antes de qualquer uso.",
    "",
    `Examinada a conta sob a natureza ${nature.title}, a atualização foi apurada conforme os critérios delimitados informados, sem substituir a conferência do título. A fonte da planilha é o arquivo “${source.fileName}”, aba “${source.sheetName}”, cabeçalho na linha ${source.headerRow}, com períodos identificados pela coluna “${source.dateColumnName}”.`,
    criteriaText,
    terms,
    `Valor original total informado: ${money(result.originalAmount)}. Natureza: ${nature.title}. Total atualizado apurado: ${money(result.total)}.`,
    installmentPremise,
    `Fase do requisitório: ${criteria.requisitionPhase === "pre-requisition" ? "pré-requisitório, declarada pelo usuário" : criteria.requisitionPhase === "requisition-issued" ? "requisitório já expedido, conforme declarado" : "não declarada nos critérios recebidos"}.`,
    `Política mensal aplicada: ${result.policyLabel} Política de arredondamento: ${result.roundingLabel}`,
    transitionLines.length ? `Transições mensais efetivamente presentes:\n${transitionLines.map((line) => `- ${line}`).join("\n")}` : "Transições mensais: nenhuma das competências de transição consta nas linhas efetivamente calculadas.",
    "Intervalos mensais: faixas fixas aplicadas automaticamente; não há ajuste manual.",
    "",
    periodText,
    "",
    `Ressalvas e caveats registrados para a natureza, períodos e premissas:\n${caveatText}`,
  ].filter(Boolean).join("\n");
}
