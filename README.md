# CalculaTJSP

Aplicação estática para calcular atualização de débitos judiciais no navegador. O motor determinístico, os critérios selecionados, as séries carregadas e a minuta permanecem no dispositivo. A microIA é opcional e funciona em um Web Worker com WebGPU; sem WebGPU ou memória suficiente, o restante do aplicativo continua disponível.

## Executar localmente

Requisitos: Node.js compatível com Vite 7 e pnpm 10.34.5.

```powershell
pnpm install --frozen-lockfile
pnpm dev:static
```

Abra o endereço local mostrado pelo Vite. A IA só baixa o modelo depois de clicar em **Baixar modelo e gerar**. O modelo quantizado requer cerca de 2,3 GB de transferência inicial e aproximadamente 3,4 GB de memória gráfica estimada; o navegador pode armazenar os assets em cache, sujeito às regras de armazenamento e limpeza do próprio navegador.

## Build e verificações

```powershell
pnpm check
pnpm test
pnpm build:static
pnpm package:static
pnpm check:bundle
pnpm check:model-assets
pnpm verify:protected
pnpm check:secrets
```

O build estático sai em `dist/public` e usa `/AppTJSP/` como base, o caminho do repositório no GitHub Pages. Antes do build, Vite confere os hashes fixos do corpus jurídico e do PDF de origem.

`pnpm package:static` gera `dist/CalculaTJSP-web-1.0.0.zip` com o site, as licenças e o manifesto de hashes. Os pesos do modelo, segredos e backups não entram no pacote. O workflow de publicação também disponibiliza esse ZIP como artefato da execução no GitHub Actions.

## IA local no navegador

- `client/src/components/legal-ai/legal-ai.worker.ts` contém prompt, seleção de páginas, validação de citações e inferência WebLLM. Dados do cálculo e instruções permanecem dentro do worker.
- O runtime WebLLM é fixado em `@mlc-ai/web-llm` 0.2.80. O download dos pesos usa a revisão imutável `3c1e2e22414b3221910af58a170b7f6d38a8b36b` do artefato MLC `jjjunho/Qwen3-4B-Instruct-2507-MLC`.
- `client/src/components/legal-ai/model-assets.json` fixa tamanho e SHA-256 de cada arquivo de modelo usado. O worker verifica cada resposta antes de entregá-la ao WebLLM. O WebAssembly também é verificado por SRI antes do uso.
- A licença indicada nos [metadados públicos do artefato](https://huggingface.co/jjjunho/Qwen3-4B-Instruct-2507-MLC) é Apache-2.0; o modelo base é [Qwen3-4B-Instruct-2507](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507). O repositório do app não inclui nem redistribui os pesos.
- As requisições do worker ficam limitadas ao artefato fixado no Hugging Face e ao runtime wasm fixado no repositório upstream do WebLLM. Nenhum dado do caso é enviado a esses hosts e não há fallback de IA remota.
- O conteúdo gerado é um rascunho não confiável que exige conferência humana. Ele não modifica nem recalcula resultados.

## Publicação

O workflow `.github/workflows/deploy-pages.yml` só executa por acionamento manual (`workflow_dispatch`). GitHub Pages serve a aplicação estática e registra o IP dos visitantes para segurança. Valores, datas, instruções do caso, planilhas e resultados não são enviados. Além dos arquivos estáticos e dos assets de modelo solicitados, o navegador consulta o histórico público da meta SELIC no Banco Central quando necessário; a consulta não contém dados do caso, mas o Banco Central recebe o IP da conexão. A publicação exige repositório público neste plano do GitHub. Os arquivos legados também ficam acessíveis no repositório, mas não são copiados para o artefato Pages.

## Legado desktop

O código anterior fica preservado em `desktop/`, `server/` e nos scripts antigos como referência. Os entrypoints, dependências e comandos de empacotamento Electron foram removidos do pacote ativo. Essas fontes não fazem parte do build estático de Pages.
