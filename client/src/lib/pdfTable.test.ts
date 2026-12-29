import { describe, expect, it } from "vitest";
import { extractPdfTable } from "./pdfTable";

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
});
