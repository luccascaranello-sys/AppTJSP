const { createReadStream } = require("node:fs");
const { createHash } = require("node:crypto");

const expectedSha256 = "2fde00ce69dd4899c70d020845e2638353015bba0fdf161b3eb965f2bca4464e";
const filePath = process.argv[2];

async function verify() {
  if (!filePath) throw new Error("Caminho do modelo ausente.");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  const actualSha256 = hash.digest("hex");
  if (actualSha256 !== expectedSha256) throw new Error("Hash SHA-256 divergente.");
}

verify().catch((error) => {
  process.stderr.write((error instanceof Error ? error.message : "Falha de integridade.") + "\n");
  process.exitCode = 1;
});
