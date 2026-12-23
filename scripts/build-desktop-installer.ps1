$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$ShellRoot = Join-Path $ProjectRoot (Join-Path 'build\windows' ('electron-shell-' + [Guid]::NewGuid().ToString('N')))
$InstallerRoot = Join-Path $ProjectRoot 'build\windows\electron'
$ProjectBinDir = Join-Path $ProjectRoot 'node_modules\.bin'
$NodeToolsDir = Join-Path $ProjectRoot 'build\windows\scratch\node\node-v22.22.0-win-x64'
$ProjectManifest = Get-Content -LiteralPath (Join-Path $ProjectRoot 'package.json') -Raw | ConvertFrom-Json
$NodeExe = Join-Path $ProjectRoot 'build\windows\runtime\node\node.exe'
$ElectronBuilderCli = Join-Path $ProjectRoot 'node_modules\electron-builder\cli.js'
$BuilderConfig = Join-Path $ProjectRoot 'desktop\electron-builder.config.cjs'

if (-not (Test-Path -LiteralPath $NodeExe -PathType Leaf)) { throw 'O runtime Node.js local verificado está ausente.' }
if (-not (Test-Path -LiteralPath (Join-Path $NodeToolsDir 'npm.cmd') -PathType Leaf)) { throw 'As ferramentas locais npm do ZIP Node verificado estão ausentes.' }
if (-not (Test-Path -LiteralPath (Join-Path $ProjectBinDir 'pnpm.cmd') -PathType Leaf)) { throw 'O pnpm local do projeto está ausente.' }
if (-not (Test-Path -LiteralPath $ElectronBuilderCli -PathType Leaf)) { throw 'electron-builder não está instalado no projeto.' }
if (-not ([System.IO.Path]::GetFullPath($InstallerRoot).StartsWith([System.IO.Path]::GetFullPath((Join-Path $ProjectRoot 'build\windows')).TrimEnd('\') + '\', [System.StringComparison]::OrdinalIgnoreCase))) { throw 'Caminho de saída do instalador fora da pasta de build.' }
foreach ($required in @('dist\index.js', 'dist\public\index.html', 'build\windows\app-runtime\node_modules', 'build\windows\runtime\node\node.exe', 'build\windows\runtime\llama.cpp\llama-server.exe', 'build\windows\licencas')) {
  if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot $required))) { throw "Arquivo de entrada do instalador ausente: $required" }
}

if (Test-Path -LiteralPath $ShellRoot) { Remove-Item -LiteralPath $ShellRoot -Recurse -Force }
New-Item -ItemType Directory -Force -Path $ShellRoot | Out-Null
Copy-Item -LiteralPath (Join-Path $ProjectRoot 'desktop\main.cjs') -Destination (Join-Path $ShellRoot 'main.cjs') -Force
$DesktopManifest = Get-Content -LiteralPath (Join-Path $ProjectRoot 'desktop\package.json') -Raw | ConvertFrom-Json
$DesktopManifest.version = $ProjectManifest.version
$DesktopManifestJson = ConvertTo-Json -InputObject $DesktopManifest -Depth 8
[System.IO.File]::WriteAllText((Join-Path $ShellRoot 'package.json'), $DesktopManifestJson, [System.Text.UTF8Encoding]::new($false))
[System.IO.File]::WriteAllText((Join-Path $ShellRoot 'pnpm-workspace.yaml'), "packages: []`n", [System.Text.UTF8Encoding]::new($false))
if (Test-Path -LiteralPath $InstallerRoot) { Remove-Item -LiteralPath $InstallerRoot -Recurse -Force }
New-Item -ItemType Directory -Force -Path $InstallerRoot | Out-Null

Push-Location $ShellRoot
try {
  $SensitiveEnvironmentPattern = '(?i)(TOKEN|SECRET|PASSWORD|CREDENTIAL|API[_-]?KEY|PRIVATE[_-]?KEY|ACCESS[_-]?KEY|DATABASE_URL|AWS_|MANUS_|GOOGLE_|VITE_|GITHUB_|NPM_CONFIG_|PNPM_CONFIG_|^NODE_OPTIONS$|^NODE_PATH$)'
  Get-ChildItem Env: | Where-Object { $_.Name -match $SensitiveEnvironmentPattern } | ForEach-Object {
    Remove-Item -LiteralPath ("Env:" + $_.Name)
  }
  $env:PATH = $ProjectBinDir + ';' + $NodeToolsDir + ';' + (Split-Path $NodeExe) + ';' + $env:SystemRoot + '\System32;' + $PSHOME
  $env:CALCULATJSP_ELECTRON_APPDIR = $ShellRoot
  $env:TEMP = Join-Path $ProjectRoot 'build\windows\tmp'
  $env:TMP = $env:TEMP
  & $NodeExe $ElectronBuilderCli --config $BuilderConfig --win nsis --x64 --publish never
  if ($LASTEXITCODE -ne 0) { throw "electron-builder falhou com código $LASTEXITCODE." }
}
finally {
  Pop-Location
}
