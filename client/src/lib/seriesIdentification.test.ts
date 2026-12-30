import { describe, expect, it } from "vitest";
import { compatibleSeriesColumn, identifySeries } from "./seriesIdentification";
import type { ParsedDataset } from "./types";

const dataset = (columns: string[]): ParsedDataset => ({ fileName: "synthetic.md", sheetName: "test", headerRow: 1, dateColumn: 0, columns, records: [], warnings: [] });

describe("identificação automática de séries", () => {
  it("distingue IPCA, IPCA-E e IPCA-15", () => {
    const source = dataset(["Competência", "IPCA — variação mensal (%)", "IPCA-E — variação mensal (%)", "IPCA-15 — variação mensal (%)"]);
    expect(identifySeries(source, "ipca").column).toBe("IPCA — variação mensal (%)");
    expect(identifySeries(source, "ipca-e").representation).toBe("monthly-percent");
    expect(identifySeries(source, "ipca-15").column).toBe("IPCA-15 — variação mensal (%)");
  });
  it("exige decisão manual se houver mais de uma coluna mensal candidata", () => {
    const result = identifySeries(dataset(["Competência", "SELIC mensal A (%)", "SELIC mensal B (%)"]), "selic");
    expect(result.column).toBeNull();
    expect(result.candidates).toHaveLength(2);
  });
  it("identifica mensal SELIC e IPCA-E mesmo quando há competência ausente", () => {
    const source = dataset(["Competência", "IPCA — variação mensal (%)", "IPCA-E — variação mensal (%)", "SELIC — variação mensal (%)", "SELIC acumulada (%)"]);
    source.records = [{ month: "2026-12", rowNumber: 1, values: { "IPCA — variação mensal (%)": null, "IPCA-E — variação mensal (%)": 0.5, "SELIC — variação mensal (%)": null, "SELIC acumulada (%)": 30 } }];
    expect(identifySeries(source, "ipca", ["2026-12"]).column).toBe("IPCA — variação mensal (%)");
    expect(identifySeries(source, "ipca-e", ["2026-12"]).column).toBe("IPCA-E — variação mensal (%)");
    expect(identifySeries(source, "selic", ["2026-12"]).column).toBe("SELIC — variação mensal (%)");
    expect(identifySeries(source, "selic").column).toBe("SELIC — variação mensal (%)");
  });
  it("não presume representação de cabeçalho ambíguo", () => {
    expect(identifySeries(dataset(["Competência", "IPCA-E"]), "ipca-e").representation).toBeNull();
    expect(identifySeries(dataset(["Competência", "IPCA-E fator acumulado"]), "ipca-e").representation).toBe("index-level");
  });
  it("escolhe a única série com cobertura no período necessário", () => {
    const source = dataset(["Competência", "SELIC mensal A (%)", "SELIC mensal B (%)"]);
    source.records = [{ month: "2022-01", rowNumber: 1, values: { "SELIC mensal A (%)": 1, "SELIC mensal B (%)": null } }, { month: "2022-02", rowNumber: 2, values: { "SELIC mensal A (%)": 2, "SELIC mensal B (%)": 3 } }];
    expect(identifySeries(source, "selic", ["2022-01", "2022-02"]).column).toBe("SELIC mensal A (%)");
    expect(identifySeries(source, "selic", ["2022-02"]).column).toBeNull();
  });
  it("prefere variação mensal quando séries equivalentes cobrem o período", () => {
    const source = dataset(["Competência", "SELIC mensal (%)", "SELIC fator acumulado"]);
    source.records = [{ month: "2022-01", rowNumber: 1, values: { "SELIC mensal (%)": 0, "SELIC fator acumulado": 100 } }, { month: "2022-02", rowNumber: 2, values: { "SELIC mensal (%)": 2, "SELIC fator acumulado": 102 } }];
    expect(identifySeries(source, "selic", ["2022-02"]).column).toBe("SELIC mensal (%)");
  });
  it("prefere a coluna mensal ao acumulado quando ambas cobrem a competência", () => {
    const source = dataset(["Competência", "SELIC mensal (%)", "SELIC acumulada (%)"]);
    source.records = [{ month: "2022-01", rowNumber: 1, values: { "SELIC mensal (%)": 0, "SELIC acumulada (%)": 0 } }, { month: "2022-02", rowNumber: 2, values: { "SELIC mensal (%)": 1, "SELIC acumulada (%)": 10 } }];
    expect(identifySeries(source, "selic", ["2022-02"]).column).toBe("SELIC mensal (%)");
  });
  it("impede rótulos conhecidos incompatíveis, mas permite uma coluna sem nome reconhecível", () => {
    expect(compatibleSeriesColumn("IPCA-E", "ipca")).toBe(false);
    expect(compatibleSeriesColumn("IPCA-15", "ipca")).toBe(false);
    expect(compatibleSeriesColumn("Meta Selic anual", "selic")).toBe(false);
    expect(compatibleSeriesColumn("Série A", "ipca")).toBe(true);
  });
});
