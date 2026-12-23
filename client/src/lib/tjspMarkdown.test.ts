import { describe, expect, it } from "vitest";
import {
  mergeTjspMarkdownDatasets, parseTjspMarkdownText, readTjspMarkdown,
  validateTjspMarkdownBatch, TJSP_SELIC_MONTHLY_COLUMN, TJSP_SELIC_CUMULATIVE_COLUMN,
} from "./tjspMarkdown";

describe("importação exclusiva de Markdown", () => {
  it("lê tabela Markdown com IPCA, IPCA-E e SELIC em competências", () => {
    const data = `# Tabela de índices

| Competência | IPCA mensal (%) | IPCA-E mensal (%) | SELIC mensal (%) |
|:--|--:|--:|--:|
| 2025-10 | 0,25 | 0,40 | 0,50 |
| 2025-11 | 0,30 | 0,35 | 0,45 |
`;
    const parsed = parseTjspMarkdownText(data, "indices.md");
    expect(parsed.records).toHaveLength(2);
    expect(parsed.records[0].month).toBe("2025-10");
    expect(parsed.records[0].values["IPCA — variação mensal (%)"]).toBe(0.25);
    expect(parsed.records[0].values["IPCA-E — variação mensal (%)"]).toBe(0.4);
    expect(parsed.records[0].values[TJSP_SELIC_MONTHLY_COLUMN]).toBe(0.5);
  });

  it("deriva SELIC mensal pela diferença dos acumulados quando a tabela fornece acumulados", () => {
    const data = `| Competência | SELIC acumulada (%) |
|---|---:|
| 2022-01 | 0,77 |
| 2022-02 | 1,50 |
`;
    const parsed = parseTjspMarkdownText(data);
    expect(parsed.records[1].values[TJSP_SELIC_CUMULATIVE_COLUMN]).toBe(1.5);
    expect(parsed.records[1].values[TJSP_SELIC_MONTHLY_COLUMN]).toBeCloseTo(0.73);
  });

  it("recusa SELIC mensal que diverge da diferença entre acumulados", () => {
    const data = `| Competência | SELIC mensal (%) | SELIC acumulada (%) |
|---|---:|---:|
| 2022-01 | 0,80 | 0,77 |
| 2022-02 | 0,73 | 1,50 |`;
    expect(() => parseTjspMarkdownText(data)).toThrow(/diverge da diferença/);
  });

  it("rejeita lacunas na sequência de competências da SELIC acumulada", () => {
    const data = `| Competência | SELIC acumulada (%) |
|---|---:|
| 2022-01 | 0,77 |
| 2022-03 | 2,20 |`;
    expect(() => parseTjspMarkdownText(data)).toThrow(/lacuna na série SELIC acumulada/);
  });

  it("rejeita tabela SELIC acumulada sem a competência inicial", () => {
    const data = `| Competência | SELIC acumulada (%) |
|---|---:|
| 2022-02 | 1,50 |
`;
    expect(() => parseTjspMarkdownText(data)).toThrow(/01\/2022/);
  });

  it("rejeita competência duplicada e tabela sem cabeçalho de competência", () => {
    expect(() => parseTjspMarkdownText(`| Competência | IPCA |
|---|---:|
| 2025-10 | 0,2 |
| 2025-10 | 0,2 |`)).toThrow(/duplicada/);
    expect(() => parseTjspMarkdownText("| Índice | Valor |\n|---|---:|\n| IPCA | 1 |")).toThrow(/tabela Markdown válida/);
  });

  it("mescla tabelas MD e recusa valores conflitantes", () => {
    const one = parseTjspMarkdownText(`| Competência | IPCA mensal (%) |
|---|---:|
| 2025-10 | 0,2 |`, "a.md");
    const two = parseTjspMarkdownText(`| Competência | IPCA-E mensal (%) |
|---|---:|
| 2025-10 | 0,3 |`, "b.md");
    expect(mergeTjspMarkdownDatasets([one, two]).records[0].values).toMatchObject({
      "IPCA — variação mensal (%)": 0.2, "IPCA-E — variação mensal (%)": 0.3,
    });
    const conflict = parseTjspMarkdownText(`| Competência | IPCA mensal (%) |
|---|---:|
| 2025-10 | 0,4 |`, "c.md");
    expect(() => mergeTjspMarkdownDatasets([one, conflict])).toThrow(/valores divergentes/);
  });

  it("aceita somente extensão MD e rejeita PDF e outros formatos", async () => {
    const md = new File(["# teste"], "tabela.md", { type: "text/markdown" });
    const pdf = new File(["%PDF"], "tabela.pdf", { type: "application/pdf" });
    expect(validateTjspMarkdownBatch([md]).totalBytes).toBeGreaterThan(0);
    expect(() => validateTjspMarkdownBatch([pdf])).toThrow(/somente arquivos Markdown/);
    await expect(readTjspMarkdown(pdf)).rejects.toThrow(/somente arquivos Markdown/);
  });
});
