import { describe, expect, it } from "vitest";
import { parseIndexMarkdown } from "./markdownAdapter";
import { identifySeries } from "./seriesIdentification";
import { monthlyFactor } from "./monthlySeries";

describe("leitura de IPCA-15 em Markdown", () => {
  it("preserva IPCA-15 separado de IPCA mensal", () => {
    const dataset = parseIndexMarkdown("| Competência | IPCA mensal (%) | IPCA-15 mensal (%) |\n|---|---:|---:|\n| 2025-08 | 0,25 | 0,35 |", "synthetic.md");
    const ipca = identifySeries(dataset, "ipca");
    const ipca15 = identifySeries(dataset, "ipca-15");
    expect(ipca.column).not.toBe(ipca15.column);
    expect(ipca15.column).toBe("IPCA-15 mensal (%)");
    expect(dataset.records[0].values[ipca15.column!]).toBe(0.35);
  });
  it("preserva SELIC acumulada para derivar o fator entre competências consecutivas", () => {
    const dataset = parseIndexMarkdown("| Competência | SELIC acumulada (%) |\n|---|---:|\n| 2024-01 | 10,00 |\n| 2024-02 | 12,00 |", "synthetic.md");
    const detected = identifySeries(dataset, "selic");
    expect(detected.representation).toBe("cumulative-percent");
    expect(monthlyFactor(dataset, { column: detected.column!, representation: detected.representation! }, "2024-02", "SELIC")).toBeCloseTo(1.12 / 1.10, 12);
    expect(() => monthlyFactor(dataset, { column: detected.column!, representation: detected.representation! }, "2024-01", "SELIC")).toThrow(/base anterior/);
  });
});
