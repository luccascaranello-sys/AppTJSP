import { gzipSync } from "node:zlib";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = path.join(projectRoot, "dist", "public");
const htmlPath = path.join(outputRoot, "index.html");
const maxJavaScriptGzipBytes = 200_000;
const maxCssGzipBytes = 50_000;

function assetsFor(html, pattern, label) {
  const paths = [...html.matchAll(pattern)].map((match) => match[1]);
  if (!paths.length) throw new Error(`Nenhum arquivo inicial de ${label} foi encontrado em dist/public/index.html.`);
  return paths.map((assetUrl) => {
    const pathname = new URL(assetUrl, "https://local.invalid").pathname;
    // Vite includes the GitHub Pages project prefix in emitted URLs, while
    // dist/public contains the files below that prefix directly.
    const assetRelativePath = pathname.includes("/assets/")
      ? pathname.slice(pathname.indexOf("/assets/") + 1)
      : pathname.replace(/^\/+/, "");
    const assetPath = path.resolve(outputRoot, assetRelativePath);
    if (!assetPath.startsWith(`${outputRoot}${path.sep}`)) throw new Error(`Caminho de ativo fora da pasta de build: ${assetUrl}`);
    return assetPath;
  });
}

function measure(files) {
  return files.map((file) => {
    const source = readFileSync(file);
    return { name: path.relative(outputRoot, file), raw: statSync(file).size, gzip: gzipSync(source, { level: 9 }).byteLength };
  });
}

if (!readFileSync(htmlPath, "utf8")) throw new Error("A página inicial do build está vazia.");
const html = readFileSync(htmlPath, "utf8");
const scripts = assetsFor(html, /<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>/g, "JavaScript inicial");
const styles = assetsFor(html, /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/g, "CSS inicial");
const jsResults = measure(scripts);
const cssResults = measure(styles);
const jsTotal = jsResults.reduce((sum, asset) => sum + asset.gzip, 0);
const cssTotal = cssResults.reduce((sum, asset) => sum + asset.gzip, 0);
console.log(`JavaScript inicial gzip: ${jsTotal.toLocaleString("pt-BR")} / ${maxJavaScriptGzipBytes.toLocaleString("pt-BR")} bytes`);
for (const asset of jsResults) console.log(`  ${asset.name}: ${asset.raw.toLocaleString("pt-BR")} B raw; ${asset.gzip.toLocaleString("pt-BR")} B gzip`);
console.log(`CSS inicial gzip: ${cssTotal.toLocaleString("pt-BR")} / ${maxCssGzipBytes.toLocaleString("pt-BR")} bytes`);
for (const asset of cssResults) console.log(`  ${asset.name}: ${asset.raw.toLocaleString("pt-BR")} B raw; ${asset.gzip.toLocaleString("pt-BR")} B gzip`);
if (jsTotal > maxJavaScriptGzipBytes || cssTotal > maxCssGzipBytes) process.exitCode = 1;
