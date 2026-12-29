import { describe, expect, it } from "vitest";
import { identifySeries } from "./seriesIdentification";
import type { ParsedDataset } from "./types";

const dataset = (columns: string[]): ParsedDataset => ({ fileName: "synthetic.md", sheetName: "test", headerRow: 1, dateColumn: 0, columns, records: [], warnings: [] });

describe("identificação automática de séries", () => {
  it("distingue IPCA, IPCA-E e IPCA-15", () => {
    const source = dataset(["Competência", "IPCA — variação mensal (%)", "IPCA-E — variação mensal (%)", "IPCA-15 — variação mensal (%)"]);
    expect(identifySeries(source, "ipca").column).toBe("IPCA — variação mensal (%)");
    expect(identifySeries(source, "ipca-e").representation).toBe("monthly-percent");
    expect(identifySeries(source, "ipca-15").column).toBe("IPCA-15 — variação mensal (%)");
  });
  it("exige decisão manual se houver mais de uma coluna candidata", () => {
    const result = identifySeries(dataset(["Competência", "SELIC mensal (%)", "SELIC acumulada (%)"]), "selic");
    expect(result.column).toBeNull();
    expect(result.candidates).toHaveLength(2);
  });
  it("não presume representação de cabeçalho ambíguo", () => {
    expect(identifySeries(dataset(["Competência", "IPCA-E"]), "ipca-e").representation).toBeNull();
    expect(identifySeries(dataset(["Competência", "IPCA-E fator acumulado"]), "ipca-e").representation).toBe("index-level");
  });
});
