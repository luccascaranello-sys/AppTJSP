!macro preInit
  !ifndef BUILD_UNINSTALLER
  IfFileExists "$EXEDIR\payload\Qwen3-4B-Instruct-2507-Q4_K_M.gguf" calculatjspModelPayloadFound
  MessageBox MB_OK|MB_ICONSTOP "O modelo local não foi encontrado. Extraia o ZIP completo e execute o instalador ao lado da pasta payload."
  Abort
calculatjspModelPayloadFound:
  !endif
!macroend

!macro customInit
  IfFileExists "$INSTDIR\resources\runtime\node\node.exe" 0 calculatjspInitComplete
  IfFileExists "$INSTDIR\resources\app\stop-processes.cjs" 0 calculatjspInitStopUnavailable
  ExecWait '"$INSTDIR\resources\runtime\node\node.exe" "$INSTDIR\resources\app\stop-processes.cjs" "$INSTDIR"' $0
  StrCmp $0 0 calculatjspInitComplete
  MessageBox MB_OK|MB_ICONSTOP "Não foi possível encerrar com segurança os processos da instalação existente. Feche o CalculaTJSP e tente instalar novamente; nenhum outro processo será encerrado."
  Abort
calculatjspInitStopUnavailable:
  MessageBox MB_OK|MB_ICONSTOP "A instalação existente não contém o auxiliar seguro de encerramento. Feche o CalculaTJSP antes de atualizar; nenhum outro processo será encerrado."
  Abort
calculatjspInitComplete:
!macroend

!macro customUnInit
  IfFileExists "$INSTDIR\resources\runtime\node\node.exe" 0 calculatjspStopUnavailable
  IfFileExists "$INSTDIR\resources\app\stop-processes.cjs" 0 calculatjspStopUnavailable
  ExecWait '"$INSTDIR\resources\runtime\node\node.exe" "$INSTDIR\resources\app\stop-processes.cjs" "$INSTDIR"' $0
  StrCmp $0 0 calculatjspAfterStop
  MessageBox MB_OK|MB_ICONSTOP "Não foi possível encerrar com segurança os processos desta instalação. Feche o CalculaTJSP e tente desinstalar novamente; nenhum outro processo será encerrado."
  Abort
calculatjspStopUnavailable:
  MessageBox MB_OK|MB_ICONSTOP "O auxiliar seguro de encerramento não está disponível. Feche o CalculaTJSP e tente desinstalar novamente; nenhum outro processo será encerrado."
  Abort
calculatjspAfterStop:
  Sleep 400
!macroend

!macro customInstall
  DetailPrint "Verificando a integridade do modelo local..."
  ExecWait '"$INSTDIR\resources\runtime\node\node.exe" "$INSTDIR\resources\app\verify-model.cjs" "$EXEDIR\payload\Qwen3-4B-Instruct-2507-Q4_K_M.gguf"' $0
  StrCmp $0 0 calculatjspModelHashValid
  MessageBox MB_OK|MB_ICONSTOP "A verificação SHA-256 do modelo falhou. O modelo pode estar corrompido; extraia novamente o ZIP e tente outra vez."
  Abort
calculatjspModelHashValid:
  CreateDirectory "$INSTDIR\resources\modelos"
  CopyFiles "$EXEDIR\payload\Qwen3-4B-Instruct-2507-Q4_K_M.gguf" "$INSTDIR\resources\modelos"
  IfErrors calculatjspModelCopyFailed calculatjspModelCopyComplete
calculatjspModelCopyFailed:
  Delete "$INSTDIR\resources\modelos\Qwen3-4B-Instruct-2507-Q4_K_M.gguf"
  MessageBox MB_OK|MB_ICONSTOP "Não foi possível instalar o modelo local. Confirme o espaço livre e execute novamente o instalador a partir do ZIP extraído."
  Abort
calculatjspModelCopyComplete:
  DetailPrint "Configurando permissões de leitura para a sandbox do Electron..."
  ExecWait '"$SYSDIR\icacls.exe" "$INSTDIR" /grant "*S-1-15-2-1:(OI)(CI)(RX)" /T /C' $0
  StrCmp $0 0 calculatjspSandboxAclApplied
  MessageBox MB_OK|MB_ICONSTOP "Não foi possível configurar as permissões necessárias para a sandbox segura do Electron. A instalação foi interrompida."
  Abort
calculatjspSandboxAclApplied:
!macroend
