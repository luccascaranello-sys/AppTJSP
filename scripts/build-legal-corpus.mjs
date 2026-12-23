import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";

const execFileAsync = promisify(execFile);
const root = process.cwd();
const pdfPath = path.join(root, "knowledge", "source", "fundamentacao-juridica-app.pdf");
const outputPath = path.join(root, "knowledge", "legal-corpus.json");
const pdf = await readFile(pdfPath);
const { stdout } = await execFileAsync("pdftotext", ["-layout", pdfPath, "-"], { maxBuffer: 5 * 1024 * 1024 });
const pages = stdout.split("\f").map((text) => text.trim()).filter(Boolean);
if (pages.length !== 2) throw new Error(`Esperadas 2 páginas na fundamentação; encontradas ${pages.length}.`);
const corpus = {
  version: 1,
  source: "FUNDAMENTAÇÃO JURÍDICA DO APP",
  sourceFile: "knowledge/source/fundamentacao-juridica-app.pdf",
  sourceSha256: createHash("sha256").update(pdf).digest("hex"),
  pages: pages.map((text, index) => ({
    id: `fundamentacao-p${index + 1}`,
    page: index + 1,
    title: `Fundamentação jurídica — página ${index + 1}`,
    text,
  })),
};
await writeFile(outputPath, `${JSON.stringify(corpus, null, 2)}\n`);
process.stdout.write(`Base jurídica reconstruída: ${pages.length} páginas; SHA-256 ${corpus.sourceSha256}\n`);
