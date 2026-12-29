import { parseDailyMarkdown } from "./dailyMarkdown";
import type { DailySeriesMap } from "./dailySeries";
import { groupPdfLines, type PdfPageText } from "./pdfTable";

const norm = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const isDate = (value: string) => /^(?:\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})$/.test(value.trim());

/** Interpreta apenas tabelas que identificam explicitamente a frequência e a representação diária. */
export function extractDailyPdf(pages: PdfPageText[]): DailySeriesMap {
  if (!pages.some((page) => page.items.some((item) => item.text.trim()))) throw new Error("PDF sem texto selecionável. PDFs digitalizados não são aceitos.");
  let header: Array<{ label: string; x: number }> = [];
  const rows: string[][] = [];
  let outputLength = 0;
  for (const page of pages) {
    const lines = groupPdfLines(page.items);
    const firstData = lines.find((line) => line.some((item) => isDate(item.text)));
    if (!firstData) continue;
    const candidates = page.items.filter((item) => item.y > firstData[0].y && /\bdiari[oa]\b/.test(norm(item.text)) && /\b(selic|ipca|poupanca)\b/.test(norm(item.text)));
    if (candidates.length > 64) throw new Error("O PDF contém cabeçalhos demais para leitura segura.");
    if (candidates.length) {
      const found = candidates.map((item) => ({ label: item.text.trim(), x: item.x + item.width / 2 })).sort((a, b) => a.x - b.x);
      if (header.length && (found.length !== header.length || found.some((col, index) => norm(col.label) !== norm(header[index].label)))) throw new Error("Os cabeçalhos da tabela diária mudam entre páginas; separe os arquivos para conferência.");
      header = found;
      if (header.some((entry) => entry.label.includes("|"))) throw new Error("Cabeçalho PDF inválido.");
    }
    if (!header.length) continue;
    for (const line of lines) {
      const date = line.find((item) => isDate(item.text));
      if (!date) continue;
      const values = header.map((col, index) => {
        const left = index ? (header[index - 1].x + col.x) / 2 : col.x - 25;
        const right = index + 1 < header.length ? (col.x + header[index + 1].x) / 2 : col.x + 25;
        const matching = line.filter((item) => item !== date && item.x + item.width / 2 >= left && item.x + item.width / 2 < right && /^-?\d+(?:[,.]\d+)?%?$/.test(item.text.trim()));
        if (matching.length > 1) throw new Error(`Valores diários ambíguos em ${date.text}.`);
        return matching[0]?.text.trim() ?? "";
      });
      const row = [date.text.trim(), ...values];
      outputLength += row.reduce((sum, value) => sum + value.length + 3, 0);
      if (outputLength > 1_000_000) throw new Error("O texto diário extraído excede o limite de leitura.");
      rows.push(row);
    }
  }
  if (!header.length || !rows.length) throw new Error("Não foi identificada tabela diária no PDF. Os cabeçalhos devem indicar fator ou percentual diário.");
  const width = header.length + 1;
  const md = ["| Data | " + header.map((item) => item.label).join(" | ") + " |", "|" + Array(width).fill("---").join("|") + "|", ...rows.map((row) => `| ${row.join(" | ")} |`)].join("\n");
  return parseDailyMarkdown(md);
}
