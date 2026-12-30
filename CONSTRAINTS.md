# Restrições invioláveis — CalculaTJSP

## Atualização autorizada para o plano atual

O usuário autorizou novos módulos auxiliares para implementar o plano de atualização de datas e critérios de cálculo. Essa autorização preserva os sete arquivos protegidos e os backups; as alterações devem ser isoladas e acompanhadas de testes. A tabela TJSP de poupança será fornecida posteriormente: não presumir dados nem usar o PDF fornecido somente como referência de layout.

## Preservação funcional

- Os arquivos `client/src/lib/calculator.ts`, `tjspSelicCalculation.ts`, `legalCriteria.ts`, `minuta.ts`, `types.ts`, `natureRules.ts` e `tjspMarkdown.ts` devem permanecer byte a byte idênticos aos hashes do baseline aprovado registrados em `scripts/verify-protected-files.mjs`.
- Em 02/11/2026, o usuário aprovou explicitamente como novo baseline as versões atuais de `tjspSelicCalculation.ts`, `minuta.ts` e `tjspMarkdown.ts`, após comparação com `Code-atualizado-revisado.zip`. Os outros quatro arquivos continuam com os hashes do ZIP-base. Nenhum dos sete deve ser alterado sem nova autorização específica.
- Não modificar motor de cálculos, critérios legais, séries, arredondamentos, regras de juros ou minuta determinística.
- Toda correção fora da microIA deve ser isolada, justificada e acompanhada de teste de regressão.
- Se uma correção exigir alterar um arquivo protegido além das versões já registradas no baseline aprovado, interromper e solicitar autorização específica.

## Segurança da microIA

- Na edição web, inferência e processamento dos dados do caso acontecem somente no Worker local do navegador, usando WebGPU quando disponível.
- A edição web não envia valores, datas, instruções do usuário, arquivos de índices ou resultados do cálculo pela rede. Além dos arquivos estáticos e dos assets de modelo fixados e verificados, o usuário autorizou uma consulta ao histórico público da meta SELIC do Banco Central: endereço fixo com identificador aleatório descartável para evitar cache, sem dados do caso, sem credenciais e sem referência da página.
- Nenhuma edição usa fallback para API de IA externa. Se WebGPU, memória ou modelo não estiverem disponíveis, a microIA fica indisponível e o cálculo determinístico continua funcionando.
- Enquanto a edição desktop legada existir, seus serviços continuam restritos a loopback numérico (`127.0.0.1` ou `::1`) e suas requisições falham em redirecionamentos.
- Hashes do PDF, do corpus e de cada asset do modelo são fixados no código ou manifesto versionado e verificados antes do uso.
- Referências jurisprudenciais são comparadas como identificadores completos, nunca por substring.
- Saída do modelo é conteúdo não confiável, não pode executar código nem modificar dados de cálculo.
- A publicação pública só pode incluir corpus, modelo e avisos cuja redistribuição esteja documentada e autorizada.

## Qualidade

- Não remover, pular ou enfraquecer testes para obter build verde.
- Não adicionar dependências sem justificativa e revisão do lockfile.
- Typecheck, suíte de testes, build e verificação dos arquivos protegidos devem ser executados antes da entrega.
- Falhas não executadas ou bloqueadas por ambiente devem ser declaradas como pendentes, nunca como aprovadas.
