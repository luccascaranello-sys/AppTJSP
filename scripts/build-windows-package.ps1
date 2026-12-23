[CmdletBinding()]
param(
  [string]$OutputZip = '',
  [switch]$Offline
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$BuildRoot = Join-Path $ProjectRoot 'build\windows'
$DownloadRoot = Join-Path $BuildRoot 'downloads'
$ScratchRoot = Join-Path $BuildRoot 'scratch'
$CorepackHome = Join-Path $BuildRoot 'corepack-cache'
$RuntimeRoot = Join-Path $BuildRoot 'runtime'
$ModelRoot = Join-Path $BuildRoot 'modelos'
$LicenseRoot = Join-Path $BuildRoot 'licencas'
$AppRuntimeRoot = Join-Path $BuildRoot 'app-runtime'
$InstallerRoot = Join-Path $BuildRoot 'electron'
$ZipStageRoot = Join-Path $BuildRoot 'zip-stage'
$NodeVersion = '22.22.0'
$NodeZipName = "node-v$NodeVersion-win-x64.zip"
$NodeSha256 = 'c97fa376d2becdc8863fcd3ca2dd9a83a9f3468ee7ccf7a6d076ec66a645c77a'
$LlamaTag = 'b12034'
$LlamaZipName = "llama-$LlamaTag-bin-win-cpu-x64.zip"
$LlamaSha256 = '16c38cd9ff7487bf118a37808784245a2d639d844110f21fe9b373aaa40ff511'
$ModelFileName = 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf'
$ModelSha256 = '2fde00ce69dd4899c70d020845e2638353015bba0fdf161b3eb965f2bca4464e'
$ModelRepo = 'bartowski/Qwen_Qwen3-4B-Instruct-2507-GGUF'
$RemoteModelName = 'Qwen_Qwen3-4B-Instruct-2507-Q4_K_M.gguf'
$LocationPushed = $false

function Get-Sha256([string]$Path) {
  $Stream = [System.IO.File]::OpenRead($Path)
  $Sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    return [BitConverter]::ToString($Sha.ComputeHash($Stream)).Replace('-', '').ToLowerInvariant()
  }
  finally {
    $Sha.Dispose()
    $Stream.Dispose()
  }
}

function Assert-Sha256([string]$Path, [string]$Expected, [string]$Label) {
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "Arquivo ausente: $Path" }
  $Actual = Get-Sha256 $Path
  if ($Actual -ne $Expected.ToLowerInvariant()) { throw "SHA-256 inválido para $Label. Esperado $Expected; recebido $Actual." }
  Write-Host "SHA-256 confirmado: $Label"
}

function Invoke-Download([string]$Uri, [string]$Destination) {
  if ($Offline) { throw "Modo offline: download bloqueado para $Uri. Coloque o arquivo em $Destination." }
  Write-Host "Baixando $Uri"
  if ($script:NodeExeForBuild -and (Test-Path -LiteralPath $script:NodeExeForBuild -PathType Leaf)) {
    $DownloadCode = "const fs=require('node:fs');const url=process.argv[1];const dest=process.argv[2];const allowed=new Set(['nodejs.org','github.com','objects.githubusercontent.com','release-assets.githubusercontent.com','raw.githubusercontent.com','huggingface.co','cdn-lfs.huggingface.co','cdn-lfs.huggingface.com','cas-bridge.xethub.hf.co']);const initial=new URL(url);if(initial.protocol!=='https:'||!allowed.has(initial.hostname))throw new Error('Destino de download não autorizado');fetch(url,{redirect:'follow',signal:AbortSignal.timeout(300000)}).then(async r=>{const final=new URL(r.url);if(final.protocol!=='https:'||!allowed.has(final.hostname))throw new Error('Redirecionamento para host não autorizado');if(!r.ok)throw new Error('HTTP '+r.status);const tmp=dest+'.download';fs.writeFileSync(tmp,Buffer.from(await r.arrayBuffer()));fs.renameSync(tmp,dest)}).catch(e=>{console.error(e.message);process.exitCode=1})"
    & $script:NodeExeForBuild -e $DownloadCode $Uri $Destination
    if ($LASTEXITCODE -ne 0) { throw "Download HTTPS falhou para $Uri." }
  }
  else {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $Uri -OutFile $Destination -TimeoutSec 300
  }
  if (-not (Test-Path -LiteralPath $Destination -PathType Leaf)) { throw "Download não produziu o arquivo esperado: $Destination" }
}

function Ensure-DownloadedFile([string]$Uri, [string]$Destination, [string]$Label) {
  if (Test-Path -LiteralPath $Destination -PathType Leaf) {
    Write-Host "Reutilizando $Label já presente."
    return
  }
  Invoke-Download $Uri $Destination
}

function Invoke-Pnpm([string[]]$Arguments) {
  & $NodeExeForBuild $CorepackCli pnpm @Arguments
  if ($LASTEXITCODE -ne 0) { throw "pnpm $($Arguments -join ' ') falhou com código $LASTEXITCODE." }
}

function Reset-BuildFolder([string]$Path) {
  $ResolvedBuild = [System.IO.Path]::GetFullPath($BuildRoot).TrimEnd('\') + '\'
  $ResolvedPath = [System.IO.Path]::GetFullPath($Path)
  if (-not $ResolvedPath.StartsWith($ResolvedBuild, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Recusando limpar caminho fora da pasta de build: $ResolvedPath"
  }
  if (Test-Path -LiteralPath $ResolvedPath) { Remove-Item -LiteralPath $ResolvedPath -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $ResolvedPath | Out-Null
}

function Copy-VerifiedRuntime {
  Reset-BuildFolder $RuntimeRoot
  Reset-BuildFolder $ModelRoot
  Reset-BuildFolder $LicenseRoot
  Reset-BuildFolder $ScratchRoot

  $NodeZip = Join-Path $DownloadRoot $NodeZipName
  if (-not (Test-Path -LiteralPath $NodeZip -PathType Leaf)) {
    Invoke-Download "https://nodejs.org/dist/v$NodeVersion/$NodeZipName" $NodeZip
  }
  Assert-Sha256 $NodeZip $NodeSha256 'Node.js Windows x64'
  $NodeExtract = Join-Path $ScratchRoot 'node'
  Expand-Archive -LiteralPath $NodeZip -DestinationPath $NodeExtract -Force
  $NodeSource = Join-Path $NodeExtract "node-v$NodeVersion-win-x64"
  $NodeExe = Join-Path $NodeSource 'node.exe'
  $script:NodeExeForBuild = $NodeExe
  & $NodeExe --version | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'node.exe não inicializou corretamente.' }
  New-Item -ItemType Directory -Force -Path (Join-Path $RuntimeRoot 'node') | Out-Null
  Copy-Item -LiteralPath $NodeExe -Destination (Join-Path $RuntimeRoot 'node\node.exe') -Force

  $LlamaZip = Join-Path $DownloadRoot $LlamaZipName
  if (-not (Test-Path -LiteralPath $LlamaZip -PathType Leaf)) {
    Invoke-Download "https://github.com/ggml-org/llama.cpp/releases/download/$LlamaTag/$LlamaZipName" $LlamaZip
  }
  Assert-Sha256 $LlamaZip $LlamaSha256 'llama.cpp Windows x64 CPU'
  $LlamaExtract = Join-Path $ScratchRoot 'llama'
  Expand-Archive -LiteralPath $LlamaZip -DestinationPath $LlamaExtract -Force
  $LlamaServer = Get-ChildItem -LiteralPath $LlamaExtract -Filter 'llama-server.exe' -Recurse | Select-Object -First 1
  if (-not $LlamaServer) { throw 'llama-server.exe não foi encontrado no pacote oficial.' }
  & $LlamaServer.FullName --version | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'llama-server.exe não inicializou corretamente.' }
  New-Item -ItemType Directory -Force -Path (Join-Path $RuntimeRoot 'llama.cpp') | Out-Null
  Copy-Item -Path (Join-Path $LlamaServer.Directory.FullName '*') -Destination (Join-Path $RuntimeRoot 'llama.cpp') -Recurse -Force

  $ModelDestination = Join-Path $ModelRoot $ModelFileName
  $ModelPath = Join-Path $ProjectRoot "modelos\$ModelFileName"
  if (-not (Test-Path -LiteralPath $ModelPath -PathType Leaf)) {
    $ModelPath = $ModelDestination
    Invoke-Download "https://huggingface.co/$ModelRepo/resolve/main/$RemoteModelName" $ModelDestination
  }
  Assert-Sha256 $ModelPath $ModelSha256 'Qwen3-4B-Instruct-2507 Q4_K_M'
  if ([System.IO.Path]::GetFullPath($ModelPath) -ne [System.IO.Path]::GetFullPath($ModelDestination)) {
    Copy-Item -LiteralPath $ModelPath -Destination $ModelDestination -Force
  }

  Ensure-DownloadedFile "https://raw.githubusercontent.com/ggml-org/llama.cpp/$LlamaTag/LICENSE" (Join-Path $LicenseRoot 'LLAMA-CPP-LICENSE.txt') 'licença llama.cpp'
  Ensure-DownloadedFile 'https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507/resolve/main/LICENSE' (Join-Path $LicenseRoot 'QWEN-MODEL-LICENSE.txt') 'licença Qwen'
  Ensure-DownloadedFile "https://huggingface.co/$ModelRepo/resolve/main/README.md" (Join-Path $LicenseRoot 'QWEN-GGUF-MODEL-CARD.md') 'model card Qwen'
  Copy-Item -LiteralPath (Join-Path $NodeSource 'LICENSE') -Destination (Join-Path $LicenseRoot 'NODEJS-LICENSE.txt') -Force
  @"
CalculaTJSP

Modelo Qwen3-4B-Instruct-2507, quantização Q4_K_M
Repositório: https://huggingface.co/$ModelRepo
Modelo original: https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507
Licença do modelo original: Apache License 2.0
Quantização por: bartowski; consulte o model card incluído.
SHA-256 do GGUF: $ModelSha256

llama.cpp
Release oficial: $LlamaTag (Windows CPU x64)
Repositório: https://github.com/ggml-org/llama.cpp
Licença: MIT
SHA-256 do ZIP: $LlamaSha256

Node.js
Versão: $NodeVersion (Windows x64)
Distribuição oficial: https://nodejs.org/dist/v$NodeVersion/
Licença: MIT
SHA-256 do ZIP: $NodeSha256

Electron 45.2.1 e Electron Builder 26.18.0
Consulte as licenças dos pacotes npm instalados durante a compilação.
"@ | Set-Content -LiteralPath (Join-Path $LicenseRoot 'THIRD-PARTY-NOTICES.txt') -Encoding UTF8
}

try {
  $ProjectManifest = Get-Content -LiteralPath (Join-Path $ProjectRoot 'package.json') -Raw | ConvertFrom-Json
  if (-not $OutputZip) { $OutputZip = Join-Path $ProjectRoot "dist\CalculaTJSP-Windows-x64-$($ProjectManifest.version).zip" }
  $ZipPath = [System.IO.Path]::GetFullPath($OutputZip)
  $OutputParent = Split-Path -Parent $ZipPath
  $ProjectFullPath = [System.IO.Path]::GetFullPath($ProjectRoot).TrimEnd('\') + '\'
  if (-not $ZipPath.StartsWith($ProjectFullPath, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "O ZIP precisa ser gravado dentro da pasta do projeto: $ZipPath"
  }
  if (Test-Path -LiteralPath $ZipPath) { throw "O ZIP de saída já existe; escolha outro caminho para evitar sobrescrita: $ZipPath" }

  $SevenZipCommand = Get-Command '7z.exe' -ErrorAction SilentlyContinue
  $SevenZipPath = if ($SevenZipCommand) { $SevenZipCommand.Source } elseif (Test-Path 'C:\Program Files\7-Zip\7z.exe') { 'C:\Program Files\7-Zip\7z.exe' } else { $null }
  if (-not $SevenZipPath) { throw '7-Zip (7z.exe) é necessário para gerar e testar o ZIP64 com o modelo acima de 2 GB.' }

  New-Item -ItemType Directory -Force -Path $BuildRoot, $DownloadRoot, (Join-Path $BuildRoot 'tmp') | Out-Null
  $env:TEMP = Join-Path $BuildRoot 'tmp'
  $env:TMP = $env:TEMP
  Push-Location $ProjectRoot
  $LocationPushed = $true
  try {
    $SensitiveEnvironmentPattern = '(?i)(TOKEN|SECRET|PASSWORD|CREDENTIAL|API[_-]?KEY|PRIVATE[_-]?KEY|ACCESS[_-]?KEY|DATABASE_URL|AWS_|MANUS_|GOOGLE_|VITE_|GITHUB_|NPM_CONFIG_|PNPM_CONFIG_|^NODE_OPTIONS$|^NODE_PATH$)'
    Get-ChildItem Env: | Where-Object { $_.Name -match $SensitiveEnvironmentPattern } | ForEach-Object {
      Remove-Item -LiteralPath ("Env:" + $_.Name)
    }
    $env:CI = 'true'
    Copy-VerifiedRuntime
    $NodeExeForBuild = Join-Path $RuntimeRoot 'node\node.exe'
    $NodeSource = Join-Path (Join-Path $ScratchRoot 'node') "node-v$NodeVersion-win-x64"
    $CorepackCli = Join-Path $NodeSource 'node_modules\corepack\dist\corepack.js'
    if (-not (Test-Path -LiteralPath $CorepackCli -PathType Leaf)) { throw 'Corepack não foi encontrado no ZIP oficial do Node.js verificado.' }
    New-Item -ItemType Directory -Force -Path $CorepackHome | Out-Null
    $env:COREPACK_HOME = $CorepackHome
    $env:COREPACK_ENABLE_NETWORK = if ($Offline) { '0' } else { '1' }
    $env:PATH = (Split-Path $NodeExeForBuild) + ';' + $env:PATH
    $PnpmVersion = (& $NodeExeForBuild $CorepackCli pnpm --version).Trim()
    if ($PnpmVersion -ne '10.34.5') { throw "Versão pnpm incompatível: $PnpmVersion. Esperada 10.34.5." }
    Invoke-Pnpm @('install', '--frozen-lockfile')
    Invoke-Pnpm @('verify:protected')
    Invoke-Pnpm @('check')
    Invoke-Pnpm @('test')
    Invoke-Pnpm @('run', 'audit:deps')
    Invoke-Pnpm @('build')
    Invoke-Pnpm @('check:bundle')
    Invoke-Pnpm @('run', 'check:secrets')
    Invoke-Pnpm @('verify:protected')
    if (-not (Test-Path 'dist\index.js') -or -not (Test-Path 'dist\public\index.html')) {
      throw 'Artefatos de produção ausentes após o build.'
    }

    Reset-BuildFolder $AppRuntimeRoot
    Invoke-Pnpm @('--filter', 'calculatjsp', 'deploy', '--prod', '--legacy', $AppRuntimeRoot)

    Reset-BuildFolder $InstallerRoot
    Invoke-Pnpm @('build:desktop:win')
  }
  finally { Pop-Location }

  $Installer = Join-Path $InstallerRoot "CalculaTJSP-Setup-$($ProjectManifest.version)-win-x64.exe"
  if (-not (Test-Path -LiteralPath $Installer -PathType Leaf)) { throw "Instalador ausente: $Installer" }
  if ((Get-Item -LiteralPath $Installer).Length -ge 2GB) {
    throw 'O instalador passou de 2 GiB. O modelo deve permanecer como arquivo local ao lado do instalador, dentro do ZIP.'
  }
  Reset-BuildFolder $ZipStageRoot
  $PackageRoot = Join-Path $ZipStageRoot 'CalculaTJSP'
  New-Item -ItemType Directory -Force -Path (Join-Path $PackageRoot 'payload') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $PackageRoot 'licencas') | Out-Null
  Copy-Item -LiteralPath $Installer -Destination (Join-Path $PackageRoot 'CalculaTJSP-Setup.exe') -Force
  Copy-Item -LiteralPath (Join-Path $ModelRoot $ModelFileName) -Destination (Join-Path $PackageRoot "payload\$ModelFileName") -Force
  Copy-Item -Path (Join-Path $LicenseRoot '*') -Destination (Join-Path $PackageRoot 'licencas') -Recurse -Force
  @"
CalculaTJSP — distribuição local Windows x64

1. Extraia este ZIP para uma pasta com pelo menos 8 GB livres.
2. Execute CalculaTJSP-Setup.exe e siga as etapas. Ele instala o aplicativo e copia o modelo local da pasta payload.
3. Abra o atalho CalculaTJSP criado pelo instalador.

Este pacote inclui o instalador, o servidor local, o runtime Node.js, llama.cpp e o modelo Qwen3 em CPU x64. O modelo segue em payload\ para manter o instalador abaixo do limite de 2 GiB; o instalador confere o SHA-256 do modelo e o copia para a instalação. Mantenha a pasta payload ao lado do instalador até a instalação terminar. Cálculos e IA local funcionam sem internet depois da instalação. Recursos que dependem de serviços cloud não fazem parte desta distribuição.

O modelo ocupa aproximadamente 2,5 GB. O primeiro carregamento da IA pode levar alguns minutos. O consumo total de memória RAM será maior que o tamanho do modelo.

Requisito: Windows 10 ou 11, 64 bits.
Consulte licencas\THIRD-PARTY-NOTICES.txt e os demais avisos de terceiros.
"@ | Set-Content -LiteralPath (Join-Path $PackageRoot 'INSTRUCOES.txt') -Encoding UTF8

  $Manifest = @()
  foreach ($Directory in @((Join-Path $RuntimeRoot 'node'), (Join-Path $RuntimeRoot 'llama.cpp'))) {
    Get-ChildItem -LiteralPath $Directory -File -Recurse | ForEach-Object {
      $Relative = $_.FullName.Substring($BuildRoot.Length + 1)
      $Hash = Get-Sha256 $_.FullName
      $Manifest += "$Hash  embedded-in-CalculaTJSP-Setup.exe/$Relative"
    }
  }
  $InstallerHash = Get-Sha256 $Installer
  $Manifest += "$InstallerHash  CalculaTJSP-Setup.exe"
  $PackagedModel = Join-Path $PackageRoot "payload\$ModelFileName"
  $PackagedModelHash = Get-Sha256 $PackagedModel
  if ($PackagedModelHash -ne $ModelSha256) { throw 'O modelo copiado ao ZIP não corresponde ao hash aprovado.' }
  $Manifest += "$PackagedModelHash  payload\$ModelFileName"
  @('# SHA-256 do instalador, modelo e runtimes incorporados no instalador') + $Manifest | Set-Content -LiteralPath (Join-Path $PackageRoot 'ARTEFATOS_SHA256.txt') -Encoding ASCII

  $FinalSecretRoots = @((Join-Path $InstallerRoot 'win-unpacked\resources'), $PackageRoot)
  & $NodeExeForBuild (Join-Path $ProjectRoot 'scripts\check-package-secrets.mjs') $FinalSecretRoots
  if ($LASTEXITCODE -ne 0) { throw 'A checagem final de segredos encontrou problemas no pacote preparado.' }

  New-Item -ItemType Directory -Force -Path $OutputParent | Out-Null
  Push-Location $ZipStageRoot
  try {
    & $SevenZipPath a -tzip -mx=1 $ZipPath 'CalculaTJSP' | Out-Host
    if ($LASTEXITCODE -ne 0) { throw '7-Zip falhou ao criar o arquivo ZIP64.' }
    & $SevenZipPath t $ZipPath | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'O teste de integridade do ZIP falhou.' }
  }
  finally {
    Pop-Location
    $LocationPushed = $false
  }

  Write-Host "Pacote concluído: $ZipPath" -ForegroundColor Green
  Write-Host "Tamanho: $([math]::Round((Get-Item $ZipPath).Length / 1GB, 2)) GB"
}
finally {
  if ($LocationPushed) { Pop-Location }
}
