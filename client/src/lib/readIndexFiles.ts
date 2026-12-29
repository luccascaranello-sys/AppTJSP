import { createTjspMarkdownReadBudget, mergeTjspMarkdownDatasets } from "./tjspMarkdown";
import { readIndexMarkdown } from "./markdownAdapter";
import { extractPdfTable, type PdfPageText } from "./pdfTable";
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

export async function readIndexFiles(files: File[]): Promise<ParsedDataset> {
  if (!files.length || files.length > 5) throw new Error("Selecione de um a cinco arquivos.");
  if (files.some((file) => file.size > 20 * 1024 * 1024) || files.reduce((sum, file) => sum + file.size, 0) > 50 * 1024 * 1024) throw new Error("Limite de 20 MB por arquivo e 50 MB no total excedido.");
  const budget = createTjspMarkdownReadBudget();
  const parsed: ParsedDataset[] = [];
  for (const file of files) {
    if (/\.md$/i.test(file.name)) parsed.push(await readIndexMarkdown(file, budget));
    else if (/\.pdf$/i.test(file.name)) parsed.push(extractPdfTable(await readPdfPages(file), file.name));
    else throw new Error(`Formato não aceito: ${file.name}. Use Markdown ou PDF com texto selecionável.`);
  }
  const merged = mergeTjspMarkdownDatasets(parsed);
  return { ...merged, warnings: parsed.flatMap((dataset) => dataset.warnings) };
}
