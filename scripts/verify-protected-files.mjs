import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const protectedFiles = {
  "client/src/lib/calculator.ts": "004b5444ded406c7cb4ec13ff626680420f2db9ca8e5fa6cbb4fd35754cc7521",
  "client/src/lib/tjspSelicCalculation.ts": "38459ca055b1feb071a5487710e5528f33b6dfbbefca9d5cc8a45c9fcf19bcf9",
  "client/src/lib/legalCriteria.ts": "2dddeb0f86de471d4b38f6481916f62e4f2c4f6bc52efa9b815d645565aa8365",
  "client/src/lib/minuta.ts": "e4dfe337e285241bf0a77e84cdc34be6aadbdfdf09b8f9c4ed81b8cefffabe3d",
  "client/src/lib/types.ts": "cf02e70dfb19d2555404e741a5e910f64c49e144257360dd08dad19272ec24be",
  "client/src/lib/natureRules.ts": "2cc14f38bdc57b413b411ea6c9abfd31c6a7e40b80ccefe6836cd00ff0f5fca2",
  "client/src/lib/tjspMarkdown.ts": "addf73283c34a8cdf0662e5e9d074d63e58bcfa6dfea883a84458b10f3633907",
};

let failed = false;
for (const [relativePath, expected] of Object.entries(protectedFiles)) {
  const bytes = await readFile(path.join(root, relativePath));
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== expected) {
    console.error(`FALHA: ${relativePath} foi alterado. Esperado ${expected}; encontrado ${actual}.`);
    failed = true;
  } else {
    console.log(`OK: ${relativePath}`);
  }
}
if (failed) process.exitCode = 1;
else console.log("Todos os arquivos protegidos correspondem ao baseline aprovado registrado neste verificador.");
