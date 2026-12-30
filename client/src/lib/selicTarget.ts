import { groupPdfLines, type PdfPageText } from "./pdfTable";
import { readPdfPages } from "./readIndexFiles";

export interface SelicTargetPeriod { from: string; to: string; annualPercent: number }
export interface SelicTargetTable { fileName: string; periods: SelicTargetPeriod[] }

/** Converte tabela posicionada em três colunas, preservando datas de vigência. */
export function targetRowsFromPdf(pages: PdfPageText[]): string[][] {
  const result: string[][] = [["Início", "Fim", "Meta SELIC anual (%)"]];
  let targetSpan: { left: number; right: number } | undefined;
  for (const page of pages) {
    const lines = groupPdfLines(page.items);
    const headings = page.items.filter((item) => /meta\s*(?:da\s*)?(?:taxa\s*)?selic/i.test(item.text));
    if (headings.length > 1) throw new Error("Há mais de um cabeçalho de meta SELIC no PDF; separe as tabelas.");
    if (headings.some((item) => /mensal|ao m[eê]s|\ba\.?\s*m\.?\b/i.test(item.text))) throw new Error("A meta SELIC deve estar em taxa anual, não mensal.");
    if (headings.length === 1) targetSpan = { left: headings[0].x - 10, right: headings[0].x + headings[0].width + 10 };
    if (!targetSpan) continue;
    for (const line of lines) {
      const dates = line.flatMap((item) => [...item.text.matchAll(/\b(?:\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})\b/g)].map((match) => match[0]));
      if (dates.length < 2) continue;
      const values = line.filter((item) => /^\s*\d+(?:[,.]\d+)?\s*%?\s*$/.test(item.text) && item.x + item.width / 2 >= targetSpan!.left && item.x + item.width / 2 <= targetSpan!.right);
      if (values.length !== 1) throw new Error(`Meta SELIC ambígua ou ausente na linha de ${dates.at(-2)}.`);
      result.push([dates.at(-2)!, dates.at(-1)!, values[0].text]);
    }
  }
  if (result.length === 1) throw new Error("Não foi possível identificar períodos e coluna de meta SELIC no PDF.");
  return result;
}

function date(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim()) ?? /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const iso = m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/** Exige intervalos explícitos: ausência de cobertura não vira uma taxa presumida. */
export function parseTargetRows(rows: string[][], fileName: string, targetColumn?: number): SelicTargetTable {
  if (targetColumn !== undefined && (!Number.isInteger(targetColumn) || targetColumn < 0 || targetColumn > 100)) throw new Error("Número de coluna inválido.");
  if (rows.length > 20_000) throw new Error("Tabela de meta SELIC excede o limite de linhas.");
  const headerIndex = rows.findIndex((row) => row.some((cell) => /meta/i.test(cell) && /selic/i.test(cell)));
  if (headerIndex < 0 && targetColumn === undefined) throw new Error("Não foi identificado o cabeçalho da meta SELIC anual. Identifique a coluna na tabela.");
  const header = rows[headerIndex];
  const columns = header?.flatMap((cell, index) => /meta/i.test(cell) && /selic/i.test(cell) ? [index] : []) ?? [];
  if (targetColumn === undefined && columns.length !== 1) throw new Error("A coluna da meta SELIC está ambígua.");
  const idx = targetColumn ?? columns[0];
  const candidateHeader = header ?? rows.find((row) => row.some((cell) => /selic|taxa/i.test(cell)));
  const targetLabel = candidateHeader?.[idx] ?? "";
  if (targetColumn !== undefined && /selic/i.test(targetLabel) && !/meta/i.test(targetLabel)) throw new Error("A coluna indicada contém SELIC efetiva, não a meta SELIC.");
  if (/mensal|ao m[eê]s|\ba\.?\s*m\.?\b/i.test(targetLabel)) throw new Error("A meta SELIC deve estar em taxa anual, não mensal.");
  const periods: SelicTargetPeriod[] = [];
  for (const row of rows.slice(Math.max(0, headerIndex + 1))) {
    const dateTexts = row.flatMap((cell) => [...cell.matchAll(/\b(?:\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})\b/g)].map((match) => match[0]));
    const dates = dateTexts.map((value) => { const parsed = date(value); if (!parsed) throw new Error(`Data inválida na tabela da meta SELIC: ${value}.`); return parsed; });
    if (!dates.length) continue;
    const value = row[idx]?.trim().replace(/%/g, "").replace(",", ".");
    if (!value || !/^\d+(?:\.\d+)?$/.test(value)) throw new Error(`Meta SELIC inválida ou ausente em ${dates[0]}.`);
    const annualPercent = Number(value);
    if (!Number.isFinite(annualPercent) || annualPercent < 0 || annualPercent > 100) throw new Error(`Meta SELIC fora do intervalo em ${dates[0]}.`);
    if (dates.length < 2 || dates.length > 3 || dates.at(-1)! < dates.at(-2)!) throw new Error(`Informe início e fim de vigência da meta em ${dates[0]}.`);
    periods.push({ from: dates.at(-2)!, to: dates.at(-1)!, annualPercent });
  }
  periods.sort((a, b) => a.from.localeCompare(b.from));
  if (!periods.length) throw new Error("Nenhum intervalo de meta SELIC foi identificado.");
  for (let i = 1; i < periods.length; i++) if (periods[i].from <= periods[i - 1].to) throw new Error("Há períodos de meta SELIC sobrepostos ou conflitantes.");
  return { fileName, periods };
}

export async function readSelicTarget(file: File, targetColumn?: number): Promise<SelicTargetTable> {
  if (file.size > 20 * 1024 * 1024) throw new Error("O arquivo de meta SELIC excede 20 MB.");
  let rows: string[][];
  if (/\.md$/i.test(file.name)) {
    const text = await file.text();
    if (text.length > 1_000_000) throw new Error("Tabela de meta SELIC excede o limite de leitura.");
    rows = text.split(/\r?\n/).filter((line) => line.includes("|")).map((line) => line.replace(/^\s*\||\|\s*$/g, "").split("|").map((cell) => cell.trim()));
  } else if (/\.pdf$/i.test(file.name)) {
    const pages: PdfPageText[] = await readPdfPages(file);
    if (!pages.some((page) => page.items.some((item) => item.text.trim()))) throw new Error("PDF sem texto selecionável. PDFs digitalizados não são aceitos.");
    rows = targetColumn === undefined ? targetRowsFromPdf(pages) : pages.flatMap((page) => groupPdfLines(page.items).map((line) => line.map((item) => item.text.trim())));
  } else throw new Error("Use PDF com texto selecionável ou Markdown para a meta SELIC.");
  return parseTargetRows(rows, file.name, targetColumn);
}

export function targetAt(table: SelicTargetTable | undefined, dateValue: string): number {
  const period = table?.periods.find((entry) => entry.from <= dateValue && entry.to >= dateValue);
  if (!period) throw new Error(`Falta meta SELIC para ${dateValue}; confira a cobertura da tabela.`);
  return period.annualPercent;
}

export function ensureTargetCoverage(table: SelicTargetTable | undefined, from: string, to: string): void {
  let cursor = from;
  while (cursor <= to) {
    const period = table?.periods.find((entry) => entry.from <= cursor && entry.to >= cursor);
    if (!period) throw new Error(`Falta meta SELIC para ${cursor}; confira a cobertura da tabela.`);
    const next = new Date(`${period.to}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    cursor = next.toISOString().slice(0, 10);
  }
}

export function savingsRate(annualPercent: number): number {
  return annualPercent > 8.5 ? 0.005 : ((1 + annualPercent / 100) ** (1 / 12) - 1) * 0.70;
}

/** Dia 29–31: após o primeiro intervalo usa o primeiro dia dos meses seguintes. */
export function savingsPeriodStart(due: string, on: string): string {
  const d = new Date(`${due}T00:00:00Z`);
  const current = new Date(`${on}T00:00:00Z`);
  const day = d.getUTCDate();
  if (day >= 29) {
    const candidate = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1));
    const firstFollowing = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 1));
    return candidate >= firstFollowing ? candidate.toISOString().slice(0, 10) : due;
  }
  let candidate = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), day));
  if (candidate > current) candidate = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 1, day));
  return candidate.toISOString().slice(0, 10) < due ? due : candidate.toISOString().slice(0, 10);
}
