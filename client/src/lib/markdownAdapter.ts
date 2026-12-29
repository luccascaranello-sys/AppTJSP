import { parseTjspMarkdownText, TJSP_MD_LIMITS, type TjspMarkdownReadBudget } from "./tjspMarkdown";
import type { ParsedDataset } from "./types";

const placeholder = "__SERIE_QUINZENAL_PRESERVADA__";
const selicPlaceholder = "__SERIE_ACUMULADA_PRESERVADA__";

/** Preserva o cabeçalho IPCA-15 para evitar sua identificação como IPCA mensal. */
export function parseIndexMarkdown(text: string, fileName: string): ParsedDataset {
  if (text.includes(placeholder) || text.includes(selicPlaceholder)) throw new Error("O arquivo contém um identificador reservado. Renomeie a coluna e tente novamente.");
  let originalHeader = "";
  let selicHeader = "";
  const lines = text.split(/\r?\n/);
  const rewritten = lines.map((line, index) => {
    if (!/^\s*\|/.test(line) || !/^\s*\|[\s:|\-]+\|\s*$/.test(lines[index + 1] ?? "")) return line;
    const quinzenal = line.replace(/([^|]*\bIPCA\s*[-–]?\s*15\b[^|]*)/gi, (header) => {
      if (originalHeader) throw new Error("Há mais de uma coluna IPCA-15 na tabela. Renomeie ou separe as séries.");
      originalHeader = header.trim();
      return ` ${placeholder} `;
    });
    return quinzenal.replace(/([^|]*\bSELIC\b[^|]*)/gi, (header) => {
      if (!/acumulad[ao]/i.test(header)) return header;
      if (selicHeader) throw new Error("Há mais de uma coluna SELIC acumulada; separe as séries.");
      selicHeader = header.trim();
      return ` ${selicPlaceholder} `;
    });
  }).join("\n");
  const dataset = parseTjspMarkdownText(rewritten, fileName);
  const pairs: Array<[string, string]> = [[placeholder, originalHeader], [selicPlaceholder, selicHeader]];
  const replacements = new Map<string, string>(pairs.filter(([name, original]) => Boolean(original) && dataset.columns.includes(name)));
  if (!replacements.size) return dataset;
  return { ...dataset, columns: dataset.columns.map((column) => replacements.get(column) ?? column), records: dataset.records.map((record) => ({
    ...record, values: Object.fromEntries(Object.entries(record.values).map(([column, value]) => [replacements.get(column) ?? column, value])),
  })) };
}

export async function readIndexMarkdown(file: File, budget: TjspMarkdownReadBudget): Promise<ParsedDataset> {
  if (!file.name.toLowerCase().endsWith(".md") || (file.type && !["text/markdown", "text/x-markdown", "text/plain", "application/octet-stream"].includes(file.type))) throw new Error("Envie um arquivo Markdown (.md) válido.");
  if (file.size > TJSP_MD_LIMITS.maxFileBytes) throw new Error("O arquivo MD excede o limite de 20 MB.");
  const text = await file.text();
  if (text.length > TJSP_MD_LIMITS.maxCharactersPerFile || text.length > budget.charactersRemaining) throw new Error("O tamanho do texto Markdown excede o limite de leitura.");
  budget.charactersRemaining -= text.length;
  return parseIndexMarkdown(text, file.name);
}
