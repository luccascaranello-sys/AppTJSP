const { execFileSync } = require("node:child_process");
const path = require("node:path");

const installRoot = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
if (installRoot.length < 8) {
  process.stderr.write("Caminho de instalação inválido.\n");
  process.exit(1);
}

const shellScript = [
  "$ErrorActionPreference = 'Stop'",
  "$rootPrefix = [System.IO.Path]::GetFullPath($env:CALCULATJSP_INSTALL_ROOT).TrimEnd([char[]]@('\\','/')) + [System.IO.Path]::DirectorySeparatorChar",
  "$helperPid = [int]$env:CALCULATJSP_STOP_HELPER_PID",
  "try {",
  "  Get-Process -Name 'CalculaTJSP','node','llama-server' -ErrorAction SilentlyContinue | ForEach-Object {",
  "    if ($_.Id -eq $helperPid) { return }",
  "    $executable = $_.Path",
  "    if ($executable -and ([System.IO.Path]::GetFullPath($executable)).StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) { Stop-Process -Id $_.Id -Force -ErrorAction Stop }",
  "  }",
  "} catch { exit 1 }",
  "exit 0",
].join("\r\n");

const windowsDirectory = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows";
const temporaryDirectory = process.env.TEMP || process.env.TMP || path.join(windowsDirectory, "Temp");
const childEnvironment = {
  SystemRoot: windowsDirectory,
  WINDIR: windowsDirectory,
  PATH: [
    path.join(windowsDirectory, "System32"),
    path.join(windowsDirectory, "System32", "WindowsPowerShell", "v1.0"),
  ].join(path.delimiter),
  PSModulePath: process.env.PSModulePath || "",
  TEMP: temporaryDirectory,
  TMP: temporaryDirectory,
  CALCULATJSP_INSTALL_ROOT: installRoot,
  CALCULATJSP_STOP_HELPER_PID: String(process.pid),
};

try {
  execFileSync("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy",
    "Bypass",
    "-Command",
    shellScript,
  ], {
    env: childEnvironment,
    windowsHide: true,
    stdio: "ignore",
  });
} catch {
  process.stderr.write("Não foi possível encerrar com segurança os processos desta instalação.\n");
  process.exitCode = 1;
}
