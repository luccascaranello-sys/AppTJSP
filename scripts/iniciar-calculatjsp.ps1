$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$App = Join-Path $Root 'aplicativo'
$Node = Join-Path $Root 'runtime\node\node.exe'
$Llama = Join-Path $Root 'runtime\llama.cpp\llama-server.exe'
$Model = Join-Path $Root 'modelos\Qwen3-4B-Instruct-2507-Q4_K_M.gguf'
$Logs = Join-Path $Root 'logs'
$LlamaOut = Join-Path $Logs 'llama-server.stdout.log'
$LlamaErr = Join-Path $Logs 'llama-server.stderr.log'
$AppOut = Join-Path $Logs 'calculatjsp.stdout.log'
$AppErr = Join-Path $Logs 'calculatjsp.stderr.log'
$LlamaProcess = $null
$AppProcess = $null
$ExitCode = 0

function Test-HttpReady([string]$Uri, [int]$TimeoutSeconds, [System.Diagnostics.Process]$Process) {
  $Deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $Deadline) {
    if ($Process.HasExited) { throw "O processo encerrou antes de ficar disponível: $Uri" }
    try {
      $Response = Invoke-WebRequest -Uri $Uri -Method Get -TimeoutSec 2 -UseBasicParsing
      if ($Response.StatusCode -ge 200 -and $Response.StatusCode -lt 300) { return $true }
    } catch { Start-Sleep -Seconds 2 }
  }
  throw "Tempo esgotado aguardando $Uri. Consulte os arquivos na pasta logs."
}

try {
  foreach ($File in @($Node, $Llama, $Model, (Join-Path $App 'dist\index.js'), (Join-Path $App 'dist\public\index.html'))) {
    if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { throw "Arquivo obrigatório ausente: $File" }
  }
  New-Item -ItemType Directory -Force -Path $Logs | Out-Null

  $env:LOCAL_LLM_BASE_URL = 'http://127.0.0.1:8081'
  $env:LOCAL_LLM_MODEL = 'Qwen3-4B-Instruct-2507'
  $env:HOST = '127.0.0.1'
  $env:PORT = '3000'
  $env:NODE_ENV = 'production'

  Write-Host 'Iniciando o modelo jurídico local. A primeira carga pode levar alguns minutos.'
  $LlamaArgs = '-m "' + $Model + '" --host 127.0.0.1 --port 8081 --cors-origins http://127.0.0.1:3000,http://localhost:3000 --no-cors-credentials --ctx-size 8192 --n-gpu-layers 0 --offline --alias Qwen3-4B-Instruct-2507'
  $LlamaProcess = Start-Process -FilePath $Llama -ArgumentList $LlamaArgs -WorkingDirectory $Root -PassThru -WindowStyle Hidden -RedirectStandardOutput $LlamaOut -RedirectStandardError $LlamaErr
  [void](Test-HttpReady 'http://127.0.0.1:8081/health' 180 $LlamaProcess)

  Write-Host 'Iniciando o CalculaTJSP.'
  $AppProcess = Start-Process -FilePath $Node -ArgumentList 'dist/index.js' -WorkingDirectory $App -PassThru -WindowStyle Hidden -RedirectStandardOutput $AppOut -RedirectStandardError $AppErr
  [void](Test-HttpReady 'http://127.0.0.1:3000/api/health' 60 $AppProcess)

  Write-Host ''
  Write-Host 'CalculaTJSP disponível em http://127.0.0.1:3000' -ForegroundColor Green
  Write-Host 'MicroIA local disponível em http://127.0.0.1:8081'
  Write-Host 'Mantenha esta janela aberta. Pressione Enter para encerrar os dois serviços.'
  Start-Process 'http://127.0.0.1:3000'
  [void](Read-Host)
}
catch {
  $ExitCode = 1
  Write-Host "ERRO: $_" -ForegroundColor Red
}
finally {
  foreach ($Process in @($AppProcess, $LlamaProcess)) {
    if ($null -ne $Process -and -not $Process.HasExited) {
      Stop-Process -Id $Process.Id -Force -ErrorAction SilentlyContinue
    }
  }
  Write-Host 'Serviços locais encerrados.'
}
exit $ExitCode
