import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skipDirNames = new Set([
  ".git",
  ".audit-downloads",
  "scratch",
  "downloads",
  "tmp",
  "node_modules",
]);
const secretFileNames = new Set([".env", ".env.local", ".env.production", "credentials.json", "id_rsa", "id_ed25519"]);
const secretFileSuffixes = [".pem", ".p12", ".pfx", ".key"];
const contentPatterns = [
  { name: "AWS access key", regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "private key block", regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: "database URL with password", regex: /\b(?:mysql|postgres|mongodb(?:\+srv)?):\/\/[^/\s:]+:[^/\s@]+@/gi },
  { name: "inline cloud key assignment", regex: /\b(?:MANUS_API_KEY|MANUS_JWT_SECRET|AWS_SECRET_ACCESS_KEY|DATABASE_URL)\s*=\s*["']?(?![\"']?$)(?!test(?:-only)?\b)[^\s"']{8,}/g },
];

const roots = process.argv.slice(2).map((entry) => path.resolve(entry));
const packageScanRoots = [
  path.join(projectRoot, "dist"),
  path.join(projectRoot, "desktop"),
  path.join(projectRoot, "build", "windows", "electron-shell"),
  path.join(projectRoot, "build", "windows", "electron", "win-unpacked", "resources"),
  path.join(projectRoot, "build", "windows", "zip-stage"),
  path.join(projectRoot, "build", "windows", "app-runtime"),
];
const scanRoots = (roots.length ? roots : [projectRoot, ...packageScanRoots]).filter((root) => {
  try {
    return statSync(root).isDirectory();
  } catch {
    return false;
  }
}).filter((root, index, all) => !all.some((parent, parentIndex) => parentIndex !== index && root.startsWith(`${parent}${path.sep}`)));

function shouldSkipDir(name) {
  return skipDirNames.has(name);
}

function walk(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!shouldSkipDir(entry.name)) walk(fullPath, files);
      continue;
    }
    if (entry.isFile()) files.push(fullPath);
  }
  return files;
}

const findings = [];
for (const root of scanRoots) {
  for (const file of walk(root)) {
    const base = path.basename(file);
    if (secretFileNames.has(base) || secretFileSuffixes.some((suffix) => base.toLowerCase().endsWith(suffix))) {
      findings.push(`${path.relative(projectRoot, file)}: arquivo confidencial não deve entrar no pacote`);
      continue;
    }
    // Dependências podem conter chaves fictícias em documentação; seus nomes de arquivo ainda são verificados acima.
    if (file.split(path.sep).includes("node_modules")) continue;
    if (!/\.(asar|js|cjs|mjs|json|html|txt|md|map)$/i.test(file)) continue;
    let text;
    try {
      const stat = statSync(file);
      if (stat.size > (file.toLowerCase().endsWith(".asar") ? 256_000_000 : 8_000_000)) continue;
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const pattern of contentPatterns) {
      if (pattern.regex.test(text)) {
        findings.push(`${path.relative(projectRoot, file)}: possível ${pattern.name}`);
      }
      pattern.regex.lastIndex = 0;
    }
  }
}

if (!scanRoots.length) {
  console.log("Nenhuma pasta de artefato para varrer; execute depois do build.");
  process.exit(0);
}

if (findings.length) {
  console.error("Possíveis segredos no pacote:");
  for (const finding of findings) console.error(" - " + finding);
  process.exit(1);
}

console.log("Nenhum segredo óbvio encontrado em " + scanRoots.map((root) => path.relative(projectRoot, root) || ".").join(", "));
