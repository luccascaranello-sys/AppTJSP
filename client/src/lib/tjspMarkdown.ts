import type { MonthlyRecord, ParsedDataset } from "./types";

export const TJSP_IPCA_MONTHLY_COLUMN = "IPCA — variação mensal (%)";
export const TJSP_IPCAE_MONTHLY_COLUMN = "IPCA-E — variação mensal (%)";
export const TJSP_SELIC_MONTHLY_COLUMN = "SELIC — variação mensal (%)";
export const TJSP_SELIC_CUMULATIVE_COLUMN = "SELIC acumulada (%)";

export const TJSP_MD_LIMITS = {
  maxFiles: 5,
  maxFileBytes: 20 * 1024 * 1024,
  maxTotalBytes: 50 * 1024 * 1024,
  maxCharactersPerFile: 1_000_000,
  maxTotalCharacters: 3_000_000,
} as const;

export interface TjspMarkdownReadBudget {
  charactersRemaining: number;
}

export function createTjspMarkdownReadBudget(): TjspMarkdownReadBudget {
  return { charactersRemaining: TJSP_MD_LIMITS.maxTotalCharacters };
}

export function validateTjspMarkdownBatch(files: File[]): { totalBytes: number } {
  if (!files.length) throw new Error("Selecione ao menos um arquivo Markdown (.md).");
  if (files.length > TJSP_MD_LIMITS.maxFiles) throw new Error(`Selecione no máximo ${TJSP_MD_LIMITS.maxFiles} arquivos MD por operação.`);
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  if (files.some(file => file.size > TJSP_MD_LIMITS.maxFileBytes)) throw new Error("Cada arquivo MD deve ter no máximo 20 MB.");
  if (totalBytes > TJSP_MD_LIMITS.maxTotalBytes) throw new Error("O tamanho combinado dos arquivos MD excede 50 MB.");
  for (const file of files) {
    if (!file.name.toLowerCase().endsWith(".md") || (file.type && !["text/markdown", "text/x-markdown", "text/plain", "application/octet-stream", ""].includes(file.type))) {
      throw new Error(`Formato inválido: “${file.name}”. Envie somente arquivos Markdown com extensão .md.`);
    }
  }
  return { totalBytes };
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function parseMonth(value: string): string | null {
  const text = value.trim().toLowerCase();
  let match = text.match(/^(\d{4})[-/](0?[1-9]|1[0-2])$/);
  if (match) return `${match[1]}-${match[2].padStart(2, "0")}`;
  match = text.match(/^(0?[1-9]|1[0-2])[-/](\d{4})$/);
  if (match) return `${match[2]}-${match[1].padStart(2, "0")}`;
  const months: Record<string, string> = { jan:"01", janeiro:"01", fev:"02", fevereiro:"02", mar:"03", marco:"03", abr:"04", abril:"04", mai:"05", maio:"05", jun:"06", junho:"06", jul:"07", julho:"07", ago:"08", agosto:"08", set:"09", setembro:"09", out:"10", outubro:"10", nov:"11", novembro:"11", dez:"12", dezembro:"12" };
  match = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/^([a-z]+)[/-](\d{2}|\d{4})$/);
  if (!match || !months[match[1]]) return null;
  const year = match[2].length === 2 ? (Number(match[2]) >= 50 ? 1900 : 2000) + Number(match[2]) : Number(match[2]);
  return `${year}-${months[match[1]]}`;
}

function parseNumber(value: string): number | null {
  const cleaned = value.trim().replace(/[%\s]/g, "");
  if (!cleaned || cleaned === "—" || cleaned === "-") return null;
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function splitRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) return null;
  return trimmed.slice(1, -1).split("|").map(cell => cell.trim().replace(/\\\|/g, "|"));
}

function isSeparator(cells: string[]): boolean {
  return cells.length > 0 && cells.every(cell => /^:?-+:?$/.test(cell.replace(/\s/g, "")));
}

function canonicalColumn(header: string): string {
  const key = normalize(header);
  if (/^(competencia|data|mes|periodo|date)$/.test(key)) return "Competência";
  if (/\bselic\b/.test(key) && /acumulad/.test(key)) return TJSP_SELIC_CUMULATIVE_COLUMN;
  if (/\bipca e\b|\bipcae\b/.test(key) && (/variacao mensal/.test(key) || /%/.test(header))) return TJSP_IPCAE_MONTHLY_COLUMN;
  if (/\bipca\b/.test(key) && !/\bipca e\b/.test(key) && (/variacao mensal/.test(key) || /%/.test(header))) return TJSP_IPCA_MONTHLY_COLUMN;
  if (/\bselic\b/.test(key) && (/variacao mensal/.test(key) || /mensal/.test(key) && /%/.test(header))) return TJSP_SELIC_MONTHLY_COLUMN;
  return header.trim();
}

export function parseTjspMarkdownText(text: string, fileName = "tabela.md"): ParsedDataset {
  if (text.length > TJSP_MD_LIMITS.maxCharactersPerFile) throw new Error("O arquivo MD excede o limite de 1 milhão de caracteres.");
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const records = new Map<string, MonthlyRecord>();
  let columns: string[] = [];
  let headerRow = -1;
  for (let i = 0; i < lines.length - 1; i++) {
    const header = splitRow(lines[i]);
    const separator = splitRow(lines[i + 1]);
    if (!header || !separator || !isSeparator(separator) || header.length !== separator.length) continue;
    const mapped = header.map(canonicalColumn);
    if (!mapped.includes("Competência") || mapped.filter(c => c !== "Competência").length === 0) continue;
    columns = mapped;
    headerRow = i + 1;
    for (let j = i + 2; j < lines.length; j++) {
      const cells = splitRow(lines[j]);
      if (!cells) {
        if (records.size) break;
        continue;
      }
      if (isSeparator(cells) || cells.length !== columns.length) continue;
      const month = parseMonth(cells[columns.indexOf("Competência")]);
      if (!month) continue;
      const values: Record<string, number | null> = {};
      columns.forEach((column, index) => {
        if (column === "Competência") return;
        const value = parseNumber(cells[index] ?? "");
        if (Object.prototype.hasOwnProperty.call(values, column)) throw new Error(`Coluna duplicada “${column}” no arquivo ${fileName}.`);
        values[column] = value;
      });
      if (records.has(month)) throw new Error(`A competência ${month} está duplicada no arquivo ${fileName}.`);
      records.set(month, { month, values, rowNumber: j + 1 });
    }
    if (records.size) break;
  }
  if (!records.size) throw new Error(`Não foi encontrada uma tabela Markdown válida em “${fileName}”. Use uma tabela com cabeçalho Competência e colunas de índices.`);
  const ordered = [...records.values()].sort((a,b) => a.month.localeCompare(b.month));
  const cumulativeColumn = columns.find(c => c === TJSP_SELIC_CUMULATIVE_COLUMN);
  if (cumulativeColumn) {
    if (ordered[0].month !== "2022-01") throw new Error("A tabela SELIC acumulada precisa conter 01/2022 para estabelecer a base inicial. Não é seguro converter um trecho isolado.");
    for (let index = 1; index < ordered.length; index++) {
      const [year, month] = ordered[index - 1].month.split("-").map(Number);
      const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
      if (ordered[index].month !== next) throw new Error(`Há lacuna na série SELIC acumulada entre ${ordered[index - 1].month} e ${ordered[index].month}.`);
    }
    let previous = 0;
    for (const record of ordered) {
      const cumulative = record.values[cumulativeColumn];
      if (cumulative === null || cumulative === undefined || !Number.isFinite(cumulative) || cumulative < previous) throw new Error(`Valor acumulado SELIC inválido ou regressivo em ${record.month}.`);
      const derivedMonthly = cumulative - previous;
      const providedMonthly = record.values[TJSP_SELIC_MONTHLY_COLUMN];
      if (providedMonthly !== null && providedMonthly !== undefined && Math.abs(providedMonthly - derivedMonthly) > 1e-8) {
        throw new Error(`A variação mensal SELIC em ${record.month} diverge da diferença entre os acumulados consecutivos.`);
      }
      record.values[TJSP_SELIC_MONTHLY_COLUMN] = derivedMonthly;
      previous = cumulative;
    }
    if (!columns.includes(TJSP_SELIC_MONTHLY_COLUMN)) columns.push(TJSP_SELIC_MONTHLY_COLUMN);
  }
  return {
    fileName, sheetName: "Tabela Markdown", headerRow, dateColumn: columns.indexOf("Competência"),
    columns, records: ordered, warnings: [], 
  };
}

export function mergeTjspMarkdownDatasets(datasets: ParsedDataset[]): ParsedDataset {
  if (!datasets.length) throw new Error("Selecione ao menos um arquivo MD.");
  const columns = ["Competência", ...new Set(datasets.flatMap(d => d.columns.filter(c => c !== "Competência")))];
  const merged = new Map<string, Record<string, number | null>>();
  for (const dataset of datasets) for (const record of dataset.records) {
    const values = merged.get(record.month) ?? {};
    for (const [column, value] of Object.entries(record.values)) {
      if (Object.prototype.hasOwnProperty.call(values, column) && values[column] !== value) throw new Error(`Os arquivos MD apresentam valores divergentes para “${column}” em ${record.month}.`);
      values[column] = value;
    }
    merged.set(record.month, values);
  }
  const records = [...merged.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([month, values], index) => ({
    month, values: Object.fromEntries(columns.slice(1).map(column => [column, values[column] ?? null])), rowNumber: index + 1,
  }));
  return { fileName: datasets.map(d => d.fileName).join("; "), sheetName: datasets.map(d => d.sheetName).join(" + "), headerRow: 1, dateColumn: 0, columns, records, warnings: [] };
}

export async function readTjspMarkdown(file: File, options: { signal?: AbortSignal; budget?: TjspMarkdownReadBudget } = {}): Promise<ParsedDataset> {
  if (options.signal?.aborted) throw new Error("Leitura dos arquivos MD cancelada pelo usuário.");
  if (!file.name.toLowerCase().endsWith(".md") || (file.type && !["text/markdown", "text/x-markdown", "text/plain", "application/octet-stream", ""].includes(file.type))) {
    throw new Error(`Formato inválido: “${file.name}”. Envie somente arquivos Markdown (.md).`);
  }
  if (file.size > TJSP_MD_LIMITS.maxFileBytes) throw new Error("O arquivo MD excede o limite de 20 MB.");
  const text = await file.text();
  if (options.signal?.aborted) throw new Error("Leitura dos arquivos MD cancelada pelo usuário.");
  if (text.length > TJSP_MD_LIMITS.maxCharactersPerFile) throw new Error("O arquivo MD excede o limite de 1 milhão de caracteres.");
  if (options.budget && text.length > options.budget.charactersRemaining) throw new Error("O lote excede o limite combinado de 3 milhões de caracteres Markdown.");
  if (options.budget) options.budget.charactersRemaining -= text.length;
  return parseTjspMarkdownText(text, file.name);
}
