import { deflateRawSync } from "node:zlib";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = path.join(root, "dist", "public");
const output = path.join(root, "dist", "CalculaTJSP-web-1.0.0.zip");
if (!statSync(site, { throwIfNoEntry: false })?.isDirectory() || !statSync(path.join(site, "index.html"), { throwIfNoEntry: false })?.isFile()) {
  throw new Error("Build estático ausente: execute pnpm build:static antes de empacotar.");
}

const files = [];
function collect(directory, prefix) {
  for (const name of readdirSync(directory).sort()) {
    const absolute = path.join(directory, name);
    const relative = `${prefix}/${name}`;
    if (statSync(absolute).isDirectory()) collect(absolute, relative);
    else if (statSync(absolute).isFile()) files.push({ name: relative.replaceAll("\\", "/"), bytes: readFileSync(absolute) });
  }
}
collect(site, "site");

for (const [relative, archiveName] of [
  ["licencas/THIRD-PARTY-NOTICES.txt", "licenses/THIRD-PARTY-NOTICES.txt"],
  ["licencas/QWEN-MODEL-LICENSE.txt", "licenses/QWEN-MODEL-LICENSE.txt"],
  ["licencas/QWEN-GGUF-MODEL-CARD.md", "licenses/QWEN-GGUF-MODEL-CARD.md"],
  ["client/src/components/legal-ai/model-assets.json", "model/model-assets.json"],
]) {
  files.push({ name: archiveName, bytes: readFileSync(path.join(root, relative)) });
}

files.push({
  name: "README.txt",
  bytes: Buffer.from(
    "CalculaTJSP Web 1.0.0\n\n" +
      "Conteúdo: site estático, manifesto SHA-256 do modelo sob demanda e licenças/avisos.\n" +
      "Os pesos do modelo (cerca de 2,28 GB) não estão incluídos. O navegador os baixa\n" +
      "somente quando a pessoa inicia a microIA. Casos, arquivos e resultados são\n" +
      "processados no dispositivo. GitHub Pages pode registrar IP e metadados HTTP.\n\n" +
      "Consulte os avisos e as licenças em licenses/ antes de redistribuir componentes.\n",
    "utf8",
  ),
});

if (files.some(({ name }) => /(?:\.gguf|\.exe|\.msi|\.env(?:\.|$)|backup)/i.test(name))) {
  throw new Error("Validação do pacote falhou: arquivo proibido ou backup encontrado.");
}

const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let value = i;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  crcTable[i] = value >>> 0;
}
const crc32 = (bytes) => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const dosDate = 0x21; // 1980-01-01
const localParts = [];
const centralParts = [];
let offset = 0;
for (const file of files) {
  const name = Buffer.from(file.name, "utf8");
  const compressed = deflateRawSync(file.bytes, { level: 9 });
  const crc = crc32(file.bytes);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(dosDate, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(file.bytes.length, 22);
  local.writeUInt16LE(name.length, 26);
  localParts.push(local, name, compressed);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt16LE(dosDate, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(file.bytes.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(offset, 42);
  centralParts.push(central, name);
  offset += local.length + name.length + compressed.length;
}

const centralDirectory = Buffer.concat(centralParts);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralDirectory.length, 12);
end.writeUInt32LE(offset, 16);
writeFileSync(output, Buffer.concat([...localParts, centralDirectory, end]));

if (!files.some(({ name }) => name === "site/index.html") || !files.some(({ name }) => name === "model/model-assets.json")) {
  throw new Error("Validação do pacote falhou: faltam arquivos obrigatórios.");
}
console.log(`Pacote criado: ${path.relative(root, output)} (${files.length} arquivos).`);
