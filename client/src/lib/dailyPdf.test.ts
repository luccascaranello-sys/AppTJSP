import { describe, expect, it } from "vitest";
import { extractDailyPdf } from "./dailyPdf";

describe("extração de tabela diária em PDF", () => {
  it("lê um PDF sintético com texto e cabeçalho explícito", () => {
    const values = extractDailyPdf([{ items: [
      { text: "SELIC fator diário", x: 100, y: 200, width: 40 },
      { text: "IPCA-E percentual diário (%)", x: 200, y: 200, width: 40 },
      { text: "01/01/2022", x: 10, y: 100, width: 30 },
      { text: "1,001", x: 110, y: 100, width: 20 },
      { text: "0,2", x: 210, y: 100, width: 20 },
    ] }]);
    expect(values.selic?.["2022-01-01"]).toBeCloseTo(1.001, 12);
    expect(values["ipca-e"]?.["2022-01-01"]).toBeCloseTo(1.002, 12);
  });
  it("recusa PDF sem texto ou sem cabeçalho diário", () => {
    expect(() => extractDailyPdf([{ items: [] }])).toThrow(/sem texto selecionável/i);
    expect(() => extractDailyPdf([{ items: [{ text: "SELIC", x: 100, y: 200, width: 20 }, { text: "2022-01-01", x: 10, y: 100, width: 20 }] }])).toThrow(/não foi identificada/i);
  });
});
