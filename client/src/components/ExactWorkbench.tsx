import { useEffect, useMemo, useState } from "react";
import { parseBrazilianAmount } from "@/lib/calculator";
import { allocateToDates, calculateInstallments, earliestDueDate } from "@/lib/installments";
import { readIndexFiles } from "@/lib/readIndexFiles";
import { requiredMonths, requiredSeries } from "@/lib/requiredSeries";
import { exactMemoryCsv } from "@/lib/exactMemory";
import { buildExactMinute } from "@/lib/exactMinute";
import type { ExactNature } from "@/lib/exactDateRules";
import type { SelectedSeriesMap } from "@/lib/monthlySeries";
import type { ParsedDataset } from "@/lib/types";
import { detectedSeries, ExactSeriesSelector, type SeriesDraft } from "./ExactSeriesSelector";
import { LegalAiAssistant } from "./legal-ai/LegalAiAssistant";
import { emptyExpropriation, ExpropriationFields } from "./ExpropriationFields";
import { parseExpropriationDraft } from "@/lib/expropriationInput";
import { compensationCoverageStart } from "@/lib/expropriation";
import type { DailySeriesMap } from "@/lib/dailySeries";
import { readSelicTarget, type SelicTargetTable } from "@/lib/selicTarget";
import { compatibleSeriesColumn } from "@/lib/seriesIdentification";

type Entry = { id: string; date: string; amount: string };
type Mode = "single" | "allocated" | "individual";
const label: Record<ExactNature, string> = { geral: "Administrativa geral", servidores: "Servidores e empregados públicos", previdenciaria: "Previdenciária", tributaria: "Tributária", desapropriacao: "Desapropriação" };
const money = (amount: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(amount);
const entry = (): Entry => ({ id: crypto.randomUUID(), date: "", amount: "" });

/** Fluxo em preparação; a rota pública será trocada após a verificação integral. */
export function ExactWorkbench() {
  const [nature, setNature] = useState<ExactNature | "">("");
  const [phase, setPhase] = useState("");
  const [mode, setMode] = useState<Mode>("single");
  const [amount, setAmount] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [entries, setEntries] = useState<Entry[]>(() => [entry()]);
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [daily, setDaily] = useState<DailySeriesMap>({});
  const [dailyFile, setDailyFile] = useState("");
  const [targetFile, setTargetFile] = useState<File | null>(null);
  const [target, setTarget] = useState<SelicTargetTable | undefined>();
  const [targetColumn, setTargetColumn] = useState("");
  const [selection, setSelection] = useState<SeriesDraft>({});
  const [expropriation, setExpropriation] = useState(emptyExpropriation);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof calculateInstallments> | null>(null);
  const [copied, setCopied] = useState(false);
  let coverageStart = start;
  if (mode !== "single" && start && end) {
    try { coverageStart = earliestDueDate(start, end, entries.map((item) => item.date)); } catch { /* Os campos incompletos serão apontados ao calcular. */ }
  }
  if (nature === "desapropriacao" && coverageStart && end) {
    try { coverageStart = compensationCoverageStart(coverageStart, parseExpropriationDraft(expropriation, end)); } catch { /* Dados incompletos serão apontados ao calcular. */ }
  }
  const months = useMemo(() => {
    if (!nature || !coverageStart || !end) return {};
    try { return requiredMonths(nature, coverageStart, end); } catch { return {}; }
  }, [nature, coverageStart, end]);
  const required = Object.keys(months) as ReturnType<typeof requiredSeries>;
  const activeSeries: SelectedSeriesMap = {};
  for (const purpose of required) {
    const item = selection[purpose];
    if (!daily[purpose] && item?.column && item.representation) activeSeries[purpose] = { column: item.column, representation: item.representation };
  }
  const activeDaily = required.filter((purpose) => Boolean(daily[purpose]));
  const importWarnings = [...(dataset?.warnings ?? []), ...(Object.values(activeSeries).some((item) => /composição histórica/i.test(item?.column ?? "")) ? ["A série selecionada possui composição histórica; confira sua aplicabilidade ao período."] : [])];
  useEffect(() => { if (dataset) setSelection((current) => ({ ...detectedSeries(dataset, months), ...current })); }, [dataset, months]);

  const invalidate = () => { setResult(null); setError(""); };
  const loadTarget = async (file: File | null, column = "") => {
    invalidate(); setTarget(undefined); setTargetFile(file); setTargetColumn(column);
    if (!file) return;
    setBusy(true);
    try { setTarget(await readSelicTarget(file, column ? Number(column) - 1 : undefined)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao ler a meta SELIC."); }
    finally { setBusy(false); }
  };
  const load = async (files: File[]) => {
    invalidate(); setDataset(null); setSelection({}); setDaily({}); setDailyFile("");
    if (!files.length) return;
    setBusy(true);
    try { const parsed = await readIndexFiles(files); setDataset(parsed.monthly); setSelection(parsed.monthly ? detectedSeries(parsed.monthly, months) : {}); setDaily(parsed.daily); setDailyFile(parsed.dailyFiles.join("; ")); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao ler tabela."); }
    finally { setBusy(false); }
  };
  const run = () => {
    invalidate();
    try {
      if (!nature || (!dataset && !dailyFile)) throw new Error("Escolha a natureza e envie a tabela de índices.");
      if (phase !== "pre") throw new Error("O cálculo só está disponível antes da expedição do requisitório.");
      const expropriationCase = nature === "desapropriacao" ? parseExpropriationDraft(expropriation, end) : undefined;
      const dates = mode === "single" ? [start] : entries.map((item) => item.date);
      const actualStart = earliestDueDate(start, end, dates);
      const needed = requiredSeries(nature, compensationCoverageStart(actualStart, expropriationCase), end);
      const series: SelectedSeriesMap = {};
      for (const purpose of needed) {
        if (daily[purpose]) continue;
        const item = selection[purpose];
        if (!item?.column || !item.representation) throw new Error(`Identifique a série ${purpose} e seu formato.`);
        if (!compatibleSeriesColumn(item.column, purpose)) throw new Error(`A coluna escolhida é incompatível com a série ${purpose}.`);
        series[purpose] = { column: item.column, representation: item.representation };
      }
      const values = mode === "single" ? [{ dueDate: start, amount: parseBrazilianAmount(amount) }]
        : mode === "allocated" ? allocateToDates(parseBrazilianAmount(amount), entries.map((item) => item.date))
          : entries.map((item) => ({ dueDate: item.date, amount: parseBrazilianAmount(item.amount) }));
      const source = dataset ?? { fileName: dailyFile, sheetName: "Séries diárias", headerRow: 1, dateColumn: 0, columns: ["Data"], records: [], warnings: [] };
      setResult(calculateInstallments({ nature, endDate: end, installments: values, dataset: source, series, dailySeries: daily, expropriation: expropriationCase, selicTarget: target }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível calcular."); }
  };
  const download = () => {
    if (!result || !nature || (!dataset && !dailyFile)) return;
    const csv = exactMemoryCsv({ nature, source: [dataset?.fileName, dailyFile, target?.fileName].filter(Boolean).join("; "), endDate: end, series: activeSeries, dailyPurposes: activeDaily, warnings: importWarnings, expropriation: nature === "desapropriacao" ? parseExpropriationDraft(expropriation, end) : undefined, installments: result.installments });
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "memoria-calculo-tjsp.csv"; anchor.click(); URL.revokeObjectURL(url);
  };
  const minute = result && nature ? buildExactMinute({ nature, start, end, source: [dataset?.fileName, dailyFile, target?.fileName].filter(Boolean).join("; "), series: activeSeries, dailyPurposes: activeDaily, warnings: importWarnings, expropriation: nature === "desapropriacao" ? parseExpropriationDraft(expropriation, end) : undefined, installments: result.installments }) : "";
  const copyMinute = async () => {
    try { await navigator.clipboard.writeText(minute); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { setError("Não foi possível copiar automaticamente. Selecione o texto e copie manualmente."); }
  };
  return <section aria-label="Calculadora com datas exatas">
    <div className="bounded-grid">
      <label className="field-block"><span>Natureza jurídica</span><select value={nature} onChange={(event) => { setNature(event.target.value as ExactNature | ""); invalidate(); }}><option value="">Selecione</option>{Object.entries(label).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label className="field-block"><span>Requisitório</span><select value={phase} onChange={(event) => { setPhase(event.target.value); invalidate(); }}><option value="">Selecione</option><option value="pre">Ainda não expedido</option><option value="post">Já expedido</option></select></label>
      <label className="field-block"><span>Data inicial</span><input type="date" value={start} onChange={(event) => { setStart(event.target.value); invalidate(); }} /></label>
      <label className="field-block"><span>Data final</span><input type="date" value={end} onChange={(event) => { setEnd(event.target.value); invalidate(); }} /></label>
      <label className="field-block"><span>Valores</span><select value={mode} onChange={(event) => { setMode(event.target.value as Mode); invalidate(); }}><option value="single">Valor único</option><option value="allocated">Total rateado</option><option value="individual">Valor por parcela</option></select></label>
      {mode !== "individual" && <label className="field-block"><span>Valor total</span><input inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); invalidate(); }} /></label>}
    </div>
    {nature === "desapropriacao" && <ExpropriationFields value={expropriation} onChange={(value) => { setExpropriation(value); invalidate(); }} />}
    {mode !== "single" && <section aria-label="Vencimentos"><h3>Parcelas</h3>{entries.map((item, index) => <div className="installment-row" key={item.id}><span className="installment-number">{index + 1}</span><label className="field-block"><span>Vencimento</span><input type="date" value={item.date} onChange={(event) => { setEntries((current) => current.map((row) => row.id === item.id ? { ...row, date: event.target.value } : row)); invalidate(); }} /></label>{mode === "individual" && <label className="field-block"><span>Valor</span><input inputMode="decimal" value={item.amount} onChange={(event) => { setEntries((current) => current.map((row) => row.id === item.id ? { ...row, amount: event.target.value } : row)); invalidate(); }} /></label>}{entries.length > 1 && <button type="button" onClick={() => { setEntries((current) => current.filter((row) => row.id !== item.id)); invalidate(); }}>Remover</button>}</div>)}<button type="button" onClick={() => { setEntries((current) => [...current, entry()]); invalidate(); }}>Adicionar parcela</button></section>}
    <label className="field-block"><span>Tabelas Markdown ou PDF com texto selecionável</span><input type="file" multiple accept=".md,.pdf,text/markdown,application/pdf" disabled={busy} onChange={(event) => { void load(Array.from(event.target.files ?? [])); event.target.value = ""; }} /><small>O app identifica séries mensais e diárias; cabeçalhos devem indicar a série e seus valores.</small></label>
    <label className="field-block"><span>Tabela histórica da meta SELIC (PDF ou Markdown)</span><input type="file" accept=".md,.pdf,text/markdown,application/pdf" disabled={busy} onChange={(event) => { void loadTarget(event.target.files?.[0] ?? null); event.target.value = ""; }} /><small>Informe períodos de vigência com data inicial e final e a meta anual em percentual.</small></label>
    {targetFile && !target && <label className="field-block"><span>Número da coluna da meta anual, se a identificação automática falhar</span><input type="number" min="1" max="101" value={targetColumn} onChange={(event) => setTargetColumn(event.target.value)} /><button type="button" onClick={() => void loadTarget(targetFile, targetColumn)}>Ler coluna indicada</button></label>}
    {dailyFile && <p>{dailyFile}: séries diárias {Object.keys(daily).join(", ")}.</p>}
    {dataset && <>{importWarnings.map((warning) => <p key={warning}>{warning}</p>)}<ExactSeriesSelector dataset={dataset} required={required.filter((purpose) => !daily[purpose])} months={months} value={selection} onChange={(value) => { setSelection(value); invalidate(); }} /></>}
    {error && <p role="alert">{error}</p>}
    <button className="primary-action" type="button" onClick={run} disabled={busy}>Calcular</button>
    {result && nature && <div className="result-section" aria-live="polite"><h3>Resultado</h3><p>Original: {money(result.original)} · Principal: {money(result.principal)} · Juros: {money(result.interest)} · Total: {money(result.total)}</p><button className="secondary-action" type="button" onClick={download}>Exportar memória CSV</button>{result.installments.map((item, index) => <details key={index}><summary>Parcela {index + 1}, vencimento {item.dueDate}: {money(item.total)}</summary>{item.lines.map((line) => <p key={line.from}>{line.from} a {line.to}: {line.rule.correction}, {line.rule.interest}; correção {money(line.correction)}, juros {money(line.interest)}{line.targetPeriod && `; meta em ${line.targetPeriod}: ${line.targetPercent}% ao ano; taxa mensal ${((line.monthlyInterestRate ?? 0) * 100).toFixed(6)}%`}{line.selicFactor !== undefined && `; fatores SELIC ${line.selicFactor} e IPCA anterior ${line.priorIpcaFactor}`}</p>)}</details>)}<section className="minute-area"><h3>Texto para revisão</h3><button className="secondary-action" type="button" onClick={() => void copyMinute()}>{copied ? "Copiado" : "Copiar texto"}</button><div className="minute-text" style={{ whiteSpace: "pre-wrap" }} tabIndex={0}>{minute}</div></section><LegalAiAssistant nature={nature} result={{ coverageStart, coverageEnd: end, originalAmount: result.original, correctedPrincipal: result.principal, interestTotal: result.interest, chargesTotal: 0, total: result.total, policyLabel: "Datas exatas inclusivas; SELIC única de 01/01/2022 a 09/09/2025; desde 10/09/2025, IPCA e taxa legal simples: máximo de SELIC acumulada dividida pelo fator IPCA do IBGE anterior (regra personalizada) menos 1 e zero. Regimes anteriores dependem da natureza e constam no memorial.", roundingLabel: "Sem arredondamento intermediário; valores monetários exibidos em centavos." }} /></div>}
  </section>;
}
