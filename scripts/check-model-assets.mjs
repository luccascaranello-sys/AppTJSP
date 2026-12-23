import { readFileSync } from "node:fs";

const manifestPath = new URL("../client/src/components/legal-ai/model-assets.json", import.meta.url);
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const expectedRevision = "3c1e2e22414b3221910af58a170b7f6d38a8b36b";
const expectedRepository = "jjjunho/Qwen3-4B-Instruct-2507-MLC";
const fixedFiles = ["mlc-chat-config.json", "tokenizer.json", "tokenizer_config.json", "vocab.json", "merges.txt", "tensor-cache.json"];
const expectedFiles = [...fixedFiles, ...Array.from({ length: 74 }, (_, index) => `params_shard_${index}.bin`)];

if (manifest.revision !== expectedRevision || manifest.repository !== expectedRepository) throw new Error("O modelo aponta para revisão ou repositório não aprovados.");
if (!Array.isArray(manifest.files) || manifest.files.length !== expectedFiles.length) throw new Error("O manifesto do modelo não contém a quantidade esperada de arquivos.");

const entries = new Map();
for (const file of manifest.files) {
  if (entries.has(file.path) || !Number.isSafeInteger(file.size) || file.size <= 0 || !/^[a-f0-9]{64}$/.test(file.sha256)) throw new Error(`Entrada inválida no manifesto de modelo: ${file.path}`);
  entries.set(file.path, file);
}

for (const path of expectedFiles) if (!entries.has(path)) throw new Error(`Arquivo de modelo ausente do manifesto: ${path}`);
const totalBytes = [...entries.values()].reduce((sum, file) => sum + file.size, 0);
if (manifest.totalBytes !== totalBytes || totalBytes < 2_200_000_000) throw new Error("O tamanho total do manifesto do modelo está inconsistente.");
console.log(`Manifesto do modelo íntegro: ${entries.size} arquivos, ${(totalBytes / 1_000_000_000).toFixed(2)} GB fixados por SHA-256.`);
