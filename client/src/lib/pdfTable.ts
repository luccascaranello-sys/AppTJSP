import type { MonthlyRecord, ParsedDataset } from "./types";

export interface PositionedText { text: string; x: number; y: number; width: number }
export interface PdfPageText { items: PositionedText[] }

const key = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const names: Record<string, string> = { jan: "01", fev: "02", mar: "03", abr: "04", mai: "05", jun: "06", jul: "07", ago: "08", set: "09", out: "10", nov: "11", dez: "12" };

function month(text: string): string | null {
  const match = key(text).match(/^(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez) (\d{2}|\d{4})$/);
  if (!match) return null;
  const n = Number(match[2]);
  const y = match[2].length === 4 ? n : n >= 50 ? 1900 + n : 2000 + n;
  return `${y}-${names[match[1]]}`;
}

function numeric(text: string): number | null {
  const trimmed = text.trim();
  if (!/^-?(?:\d{1,3}(?:\.\d{3})*|\d+)(?:,\d+)?%?$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(/\./g, "").replace(",", ".").replace("%", ""));
  return Number.isFinite(value) ? value : null;
}

function group(items: PositionedText[]): PositionedText[][] {
  const lines: PositionedText[][] = [];
  for (const item of [...items].filter((entry) => entry.text.trim()).sort((a, b) => b.y - a.y)) {
    const line = lines.find((candidate) => Math.abs(candidate[0].y - item.y) < 2);
    if (line) line.push(item); else lines.push([item]);
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}

/** Extrai valores somente de colunas cujos cabeçalhos sejam reconhecidos sem ambiguidade. */
export function extractPdfTable(pages: PdfPageText[], fileName: string): ParsedDataset {
  if (!pages.some((page) => page.items.some((item) => item.text.trim()))) throw new Error("PDF sem texto selecionável. PDFs digitalizados não são aceitos.");
  const allRecords = new Map<string, MonthlyRecord>();
  let columns: Array<{ name: string; x: number }> = [];
  let guards: number[] = [];
  let headerPage = 0;
  const warnings = new Set<string>();
  for (let page = 0; page < pages.length; page++) {
    const lines = group(pages[page].items);
    const firstDataY = lines.find((line) => line.some((item) => month(item.text)))?.[0].y;
    if (firstDataY === undefined) continue;
    const headerItems = pages[page].items.filter((item) => item.y > firstDataY);
    const otherCenters = headerItems.flatMap((item) => /^(tr|moeda)$/.test(key(item.text)) ? [item.x + item.width / 2] : []);
    const recognized = headerItems.flatMap((item) => {
      const label = key(item.text);
      let name = "";
      if (/^ipca e( ibge)?$/.test(label)) name = "IPCA-E — variação mensal (%)";
      else if (/^ipca( ibge)?$/.test(label)) name = "IPCA — variação mensal (%)";
      else if (/^ipca 15( ibge)?$/.test(label)) name = "IPCA-15 — variação mensal (%)";
      else if (label === "selic") name = "SELIC — variação mensal (%)";
      else if (/^poupanca$/.test(label)) name = "Poupança — taxa mensal (%)";
      return name ? [{ name, x: item.x + item.width / 2 }] : [];
    });
    if (recognized.length) {
      const duplicated = recognized.some((item, index) => recognized.some((other, j) => j !== index && other.name === item.name));
      if (duplicated) throw new Error("Cabeçalhos repetidos no PDF tornam a identificação das colunas ambígua. Envie uma tabela legível em Markdown.");
      columns = recognized.sort((a, b) => a.x - b.x);
      guards = otherCenters;
      headerPage = page + 1;
    }
    if (!columns.length) continue;
    for (const line of lines) {
      const dateCell = line.find((item) => month(item.text));
      const competence = dateCell && month(dateCell.text);
      if (!competence) continue;
      const values: Record<string, number | null> = {};
      for (let index = 0; index < columns.length; index++) {
        const col = columns[index];
        const centers = [...columns.map((column) => column.x), ...guards].filter((x) => Math.abs(x - col.x) > 1).sort((a, b) => a - b);
        const previous = centers.filter((x) => x < col.x).at(-1);
        const next = centers.find((x) => x > col.x);
        const left = previous === undefined ? col.x - 25 : (previous + col.x) / 2;
        const right = next === undefined ? col.x + 25 : (next + col.x) / 2;
        const items = line.filter((item) => item !== dateCell && item.x + item.width / 2 >= left && item.x + item.width / 2 < right && numeric(item.text) !== null);
        if (items.length > 1) throw new Error(`A coluna ${col.name} está ambígua em ${competence}; a leitura foi interrompida.`);
        values[col.name] = items.length ? numeric(items[0].text) : null;
      }
      const prior = allRecords.get(competence);
      if (prior && JSON.stringify(prior.values) !== JSON.stringify(values)) throw new Error(`Dados conflitantes para ${competence} no PDF.`);
      allRecords.set(competence, { month: competence, values, rowNumber: page + 1 });
    }
  }
  if (!allRecords.size) throw new Error("Nenhuma tabela mensal identificável foi encontrada no PDF com texto selecionável.");
  warnings.add("Confira os cabeçalhos, a cobertura e os valores extraídos com a tabela enviada.");
  return { fileName, sheetName: "Tabela de PDF", headerRow: headerPage, dateColumn: 0, columns: ["Competência", ...columns.map((item) => item.name)], records: [...allRecords.values()].sort((a, b) => a.month.localeCompare(b.month)), warnings: [...warnings], pageCount: pages.length };
}
