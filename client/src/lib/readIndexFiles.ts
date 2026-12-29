import { createTjspMarkdownReadBudget, mergeTjspMarkdownDatasets } from "./tjspMarkdown";
import { parseIndexMarkdown } from "./markdownAdapter";
import { extractPdfTable, type PdfPageText } from "./pdfTable";
import { extractDailyPdf } from "./dailyPdf";
import { parseDailyMarkdown } from "./dailyMarkdown";
import type { DailySeriesMap } from "./dailySeries";
import type { SeriesPurpose } from "./seriesIdentification";
import type { ParsedDataset } from "./types";

export async function readPdfPages(file: File): Promise<PdfPageText[]> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useSystemFonts: false });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 200) throw new Error("O PDF excede o limite de 200 páginas.");
    const pages: PdfPageText[] = [];
    let itemCount = 0;
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const text = await page.getTextContent();
      const items = text.items.flatMap((item) => "str" in item ? [{ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width }] : []);
      itemCount += items.length;
      if (itemCount > 250_000) throw new Error("O PDF contém texto demais para processamento local seguro.");
      pages.push({ items });
      page.cleanup();
    }
    return pages;
  } finally { await task.destroy(); }
}

export interface ImportedTables { monthly: ParsedDataset | null; daily: DailySeriesMap; dailyFiles: string[] }

export async function readIndexFiles(files: File[]): Promise<ImportedTables> {
  if (!files.length || files.length > 5) throw new Error("Selecione de um a cinco arquivos.");
  if (files.some((file) => file.size > 20 * 1024 * 1024) || files.reduce((sum, file) => sum + file.size, 0) > 50 * 1024 * 1024) throw new Error("Limite de 20 MB por arquivo e 50 MB no total excedido.");
  const budget = createTjspMarkdownReadBudget();
  const parsed: ParsedDataset[] = [];
  const daily: DailySeriesMap = {};
  const dailyFiles: string[] = [];
  const mergeDaily = (next: DailySeriesMap, fileName: string) => {
    for (const [name, values] of Object.entries(next) as Array<[SeriesPurpose, Record<string, number>]>) {
      const destination = daily[name] ?? {};
      for (const [date, value] of Object.entries(values)) {
        if (Object.hasOwn(destination, date) && destination[date] !== value) throw new Error(`Valores diários conflitantes para ${name} em ${date}.`);
        destination[date] = value;
      }
      daily[name] = destination;
    }
    dailyFiles.push(fileName);
  };
  for (const file of files) {
    if (/\.md$/i.test(file.name)) {
      if (file.type && !["text/markdown", "text/x-markdown", "text/plain", "application/octet-stream"].includes(file.type)) throw new Error(`Tipo de arquivo Markdown inválido: ${file.name}.`);
      const text = await file.text();
      if (text.length > 1_000_000 || text.length > budget.charactersRemaining) throw new Error("O tamanho do texto Markdown excede o limite de leitura.");
      budget.charactersRemaining -= text.length;
      if (/\|\s*(?:\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\s*\|/.test(text)) mergeDaily(parseDailyMarkdown(text), file.name);
      else parsed.push(parseIndexMarkdown(text, file.name));
    }
    else if (/\.pdf$/i.test(file.name)) {
      const pages = await readPdfPages(file);
      const hasDailyDates = pages.some((page) => page.items.some((item) => /^(?:\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})$/.test(item.text.trim())));
      const hasMonthlyDates = pages.some((page) => page.items.some((item) => /^(?:(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[/-]\d{2,4}|\d{4}[-/](?:0?[1-9]|1[0-2])|(?:0?[1-9]|1[0-2])[-/]\d{4})$/i.test(item.text.trim())));
      const hasDailyHeader = pages.some((page) => page.items.some((item) => /diári[oa]|diari[oa]/i.test(item.text)));
      if (hasDailyDates && hasMonthlyDates && hasDailyHeader) throw new Error("O PDF mistura tabelas mensais e diárias; separe-as em arquivos para evitar perda de dados.");
      if (hasDailyDates && (hasDailyHeader || !hasMonthlyDates)) mergeDaily(extractDailyPdf(pages), file.name);
      else parsed.push(extractPdfTable(pages, file.name));
    }
    else throw new Error(`Formato não aceito: ${file.name}. Use Markdown ou PDF com texto selecionável.`);
  }
  const merged = parsed.length ? mergeTjspMarkdownDatasets(parsed) : null;
  return { monthly: merged && { ...merged, warnings: parsed.flatMap((dataset) => dataset.warnings) }, daily, dailyFiles };
}
