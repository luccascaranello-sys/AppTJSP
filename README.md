# CalculaTJSP — cumprimento de sentença

Aplicativo de apoio para cálculo de atualização de débitos judiciais, com separação entre correção monetária e juros de mora. O código aplica exclusivamente as faixas temporais e os índices descritos abaixo.

## Critérios de cálculo

| Competências | Correção monetária | Juros de mora |
|---|---|---|
| Até 12/2021, inclusive | IPCA-E | Separados, conforme a natureza do débito e os critérios do Tema 905/STJ |
| 01/2022 a 09/2025, inclusive | SELIC | SELIC única, sem juros em separado |
| A partir de 10/2025, inclusive, antes da expedição do requisitório | IPCA mensal (não IPCA-E) | SELIC − IPCA, conforme Código Civil e EC nº 136/2025 |

As faixas são automáticas e fixas. O aplicativo não permite alterar os meses de transição. A competência 12/2021 pertence ao primeiro regime; 01/2022 inicia o segundo; 09/2025 permanece no segundo; 10/2025 inicia o terceiro.

A correção monetária e os juros são campos conceitualmente separados. No primeiro período, o mapeamento dos juros é independente do IPCA-E e varia conforme a natureza do débito. No segundo período, a SELIC é aplicada uma única vez. No terceiro período, o IPCA mensal é usado para correção e, junto com a SELIC mensal, para derivar separadamente os juros pela diferença SELIC − IPCA. O terceiro regime é aplicado às quatro naturezas disponíveis.

O aplicativo não calcula a fase posterior à expedição do requisitório.

## Tecnologia

- React, TypeScript e Vite no frontend.
- Node.js, Express e tRPC no backend.
- Vitest para testes.
- pnpm como gerenciador de pacotes.

## Distribuição Windows

`pnpm package:windows` prepara um ZIP autossuficiente para Windows x64, contendo o instalador, o app desktop, o backend local, Node.js, llama.cpp, o modelo de IA local e avisos de licença. Extraia o ZIP completo e execute o instalador ao lado da pasta `payload`, onde está o modelo. O instalador confere o SHA-256 do modelo e o instala junto ao app. Após instalar, o CalculaTJSP e a microIA jurídica funcionam sem depender de serviços cloud. O ZIP tem mais de 2 GB e requer 7-Zip para ser criado e conferido.

O empacotamento requer Windows x64, Node.js 22+, pnpm 10.34.5 e conexão com a internet na etapa de montagem para baixar componentes fixados e conferi-los. O instalador resultante é criado em `dist/CalculaTJSP-Windows-x64-1.0.0.zip` (o número segue a versão do projeto). A verificação dos hashes dos arquivos protegidos é obrigatória; diferenças interrompem a montagem.

Para executar localmente:

```bash
pnpm install
pnpm dev:static
```

Para verificação:

```bash
pnpm check
pnpm test
pnpm build:static
pnpm build
```

## Fonte de dados — somente Markdown

A área de importação aceita **exclusivamente arquivos `.md`**. PDF, DOCX, XLSX, CSV, imagens e demais formatos são rejeitados.

Cada arquivo deve conter uma tabela Markdown com cabeçalho e separador padrão, incluindo uma coluna `Competência` e uma ou mais colunas de índices. Formatos de competência aceitos incluem `AAAA-MM`, `MM/AAAA` e `mmm/AAAA` (por exemplo, `out/2025`). Valores decimais podem usar vírgula ou ponto; o sinal `%` é opcional.

Exemplo:

```markdown
| Competência | IPCA mensal (%) | IPCA-E mensal (%) | SELIC mensal (%) |
|---|---:|---:|---:|
| 2025-10 | 0,25 | 0,40 | 0,50 |
| 2025-11 | 0,30 | 0,35 | 0,45 |
```

Para a SELIC acumulada, use o cabeçalho `SELIC acumulada (%)` e inclua a competência inicial `2022-01`; o parser deriva as variações mensais pela diferença entre acumulados consecutivos. Tabelas de arquivos diferentes podem ser combinadas, mas divergências para a mesma série e competência são recusadas. Não há interpolação nem extrapolação de competências ausentes.

Limites da importação: até 5 arquivos, 20 MB por arquivo e 50 MB por lote. O conteúdo é lido no navegador.

## Uso

1. Informe o termo inicial, o termo final e escolha como informar o valor: **valor único**, corrigido como um todo em sequência desde a competência inicial; **total rateado**, dividido igualmente entre as competências; ou **valor por parcela**, aplicado a cada competência.
2. Selecione a natureza do débito: tributária, previdenciária, desapropriação ou cumprimento geral.
3. Declare se o requisitório ainda não foi expedido.
4. Envie o(s) arquivo(s) Markdown com as séries necessárias.
5. Mapeie a série de correção e, no período anterior a 01/2022, a série de juros pertinente à natureza do débito. No período pós-10/2025, selecione a série IPCA mensal para correção e a SELIC mensal para derivar os juros; informe também a incidência e a base dos juros, pois esses parâmetros não são presumidos.
6. Confira a memória de cálculo e a minuta antes de utilizar o resultado.

## Limites e conferência

O aplicativo interrompe o cálculo se faltarem competências, índices ou parâmetros necessários. Não cria índices, percentuais ou taxas ausentes. A série combinada IPCA + juros não é usada como substituta de IPCA, IPCA-E ou SELIC separados.

O resultado é ferramenta de apoio e deve ser conferido com o título judicial e por profissional habilitado antes de qualquer utilização processual.
