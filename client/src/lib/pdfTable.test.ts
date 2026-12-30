import { describe, expect, it } from "vitest";
import { extractPdfTable, groupPdfLines } from "./pdfTable";
import { identifySeries, representationOf } from "./seriesIdentification";

describe("leitura de tabela PDF", () => {
  it("alinha dados sintéticos aos cabeçalhos reconhecidos", () => {
    const result = extractPdfTable([{ items: [
      { text: "IPCA (IBGE)", x: 100, y: 200, width: 20 },
      { text: "IPCA-e (IBGE)", x: 200, y: 200, width: 20 },
      { text: "SELIC", x: 300, y: 200, width: 20 },
      { text: "jan/22", x: 10, y: 100, width: 20 },
      { text: "0,50", x: 100, y: 100, width: 20 },
      { text: "0,60", x: 200, y: 100, width: 20 },
      { text: "0,70", x: 300, y: 100, width: 20 },
    ] }], "synthetic.pdf");
    expect(result.records[0].month).toBe("2022-01");
    expect(result.records[0].values["IPCA-E — variação mensal (%)"]).toBe(0.6);
    expect(result.records[0].values["SELIC — variação mensal (%)"]).toBe(0.7);
  });
  it("recusa documento sem camada de texto", () => {
    expect(() => extractPdfTable([{ items: [] }], "scan.pdf")).toThrow(/sem texto selecionável/i);
  });
  it("agrupa linhas próximas sem misturar linhas seguintes e recusa coordenadas inválidas", () => {
    const lines = groupPdfLines([{ text: "b", x: 20, y: 100.9, width: 5 }, { text: "a", x: 10, y: 101, width: 5 }, { text: "c", x: 10, y: 98, width: 5 }]);
    expect(lines.map((line) => line.map((item) => item.text))).toEqual([["a", "b"], ["c"]]);
    expect(() => groupPdfLines([{ text: "x", x: Number.NaN, y: 1, width: 1 }])).toThrow(/posições de texto inválidas/);
  });
  it("limita cabeçalhos repetidos antes de procurar candidatos", () => {
    const headers = Array.from({ length: 65 }, (_, index) => ({ text: "SELIC", x: index * 10, y: 200, width: 5 }));
    expect(() => extractPdfTable([{ items: [...headers, { text: "jan/22", x: 0, y: 100, width: 5 }] }], "synthetic.pdf")).toThrow(/cabeçalhos demais/);
  });
  it("não confunde a coluna TR intermediária com SELIC ausente", () => {
    const result = extractPdfTable([{ items: [
      { text: "IPCA-e", x: 100, y: 200, width: 20 },
      { text: "TR", x: 150, y: 200, width: 20 },
      { text: "SELIC", x: 200, y: 200, width: 20 },
      { text: "Moeda", x: 250, y: 200, width: 20 },
      { text: "jan/22", x: 10, y: 100, width: 20 },
      { text: "0,70", x: 150, y: 100, width: 20 },
    ] }], "synthetic.pdf");
    expect(result.records[0].values["SELIC — variação mensal (%)"]).toBeNull();
  });
  it("escolhe a coluna candidata mais preenchida e avisa", () => {
    const result = extractPdfTable([{ items: [
      { text: "SELIC", x: 100, y: 200, width: 20 }, { text: "SELIC", x: 200, y: 200, width: 20 },
      { text: "jan/22", x: 10, y: 100, width: 20 }, { text: "0,50", x: 100, y: 100, width: 20 }, { text: "0,70", x: 200, y: 100, width: 20 },
      { text: "fev/22", x: 10, y: 80, width: 20 }, { text: "0,80", x: 200, y: 80, width: 20 },
    ] }], "synthetic.pdf");
    expect(result.records[0].values["SELIC — variação mensal (%)"]).toBe(0.7);
    expect(result.warnings.join(" ")).toMatch(/mais de uma coluna/i);
  });
  it("escolhe a tabela vertical de maior cobertura e avisa sobre a ambiguidade", () => {
    const result = extractPdfTable([{ items: [
      { text: "SELIC", x: 100, y: 200, width: 20 },
      { text: "jan/22", x: 10, y: 190, width: 20 }, { text: "0,50", x: 100, y: 190, width: 20 },
      { text: "SELIC", x: 100, y: 150, width: 20 },
      { text: "jan/22", x: 10, y: 140, width: 20 }, { text: "0,70", x: 100, y: 140, width: 20 },
      { text: "fev/22", x: 10, y: 130, width: 20 }, { text: "0,80", x: 100, y: 130, width: 20 },
    ] }], "synthetic.pdf");
    expect(result.records.map((row) => row.month)).toEqual(["2022-01", "2022-02"]);
    expect(result.records[0].values["SELIC — variação mensal (%)"]).toBe(0.7);
    expect(result.warnings.join(" ")).toMatch(/mais de uma tabela candidata/i);
  });
  it("preserva SELIC acumulada como coluna separada", () => {
    const result = extractPdfTable([{ items: [
      { text: "SELIC", x: 100, y: 200, width: 20 }, { text: "Acumulado Selic", x: 200, y: 200, width: 20 },
      { text: "jan/22", x: 10, y: 100, width: 20 }, { text: "0,70", x: 100, y: 100, width: 20 }, { text: "0,70", x: 200, y: 100, width: 20 },
    ] }], "synthetic.pdf");
    expect(result.columns).toContain("SELIC acumulada (%)");
    expect(result.records[0].values["SELIC acumulada (%)"]).toBe(0.7);
  });
  it("reconhece competências numéricas em PDFs", () => {
    const result = extractPdfTable([{ items: [{ text: "SELIC", x: 100, y: 200, width: 20 }, { text: "01/2022", x: 10, y: 100, width: 20 }, { text: "0,70", x: 100, y: 100, width: 20 }] }], "synthetic.pdf");
    expect(result.records[0].month).toBe("2022-01");
  });
  it("preserva coluna desconhecida para identificação manual", () => {
    const result = extractPdfTable([{ items: [
      { text: "Competência", x: 10, y: 200, width: 50 }, { text: "Série A", x: 100, y: 200, width: 30 },
      { text: "01/2022", x: 10, y: 100, width: 20 }, { text: "0,70", x: 100, y: 100, width: 30 },
    ] }], "synthetic.pdf");
    expect(result.columns).toContain("Série A");
    expect(result.records[0].values["Série A"]).toBe(0.7);
    expect(identifySeries(result, "selic").column).toBeNull();
    expect(result.warnings.join(" ")).toMatch(/selecione-a manualmente/i);
  });
  it("preserva índice CNJ com cabeçalho dividido e não presume sua composição histórica", () => {
    const result = extractPdfTable([{ items: [
      { text: "IPCA-e", x: 100, y: 200, width: 20 },
      { text: "Tabela Res. CNJ", x: 200, y: 200, width: 40 },
      { text: "nº 303/19-IPCA-", x: 200, y: 190, width: 40 },
      { text: "E", x: 218, y: 180, width: 4 },
      { text: "jan/22", x: 10, y: 100, width: 20 },
      { text: "1.234,56", x: 200, y: 100, width: 40 },
    ] }], "synthetic.pdf");
    const column = result.columns.find((name) => name.includes("Tabela CNJ"));
    expect(column).toBeTruthy();
    expect(result.records[0].values[column!]).toBe(1234.56);
    expect(representationOf(column!)).toBe("index-level");
    expect(identifySeries(result, "ipca-e", ["2022-01"]).column).toBe("IPCA-E — variação mensal (%)");
    expect(result.records[0].values["IPCA-E — variação mensal (%)"]).toBeNull();
    expect(result.warnings.join(" ")).not.toMatch(/composição histórica/);
  });
});
