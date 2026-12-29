import { describe, expect, it } from "vitest";
import { calculateExactInstallment } from "./exactCalculation";
import type { ParsedDataset } from "./types";
import type { SelectedSeriesMap } from "./monthlySeries";

const dataset: ParsedDataset = { fileName: "synthetic.md", sheetName: "teste", headerRow: 1, dateColumn: 0, columns: ["Competência", "ipca-e", "ipca", "ipca15", "selic"], records: ["2021-12", "2022-01", "2025-08", "2025-09"].map((month, i) => ({ month, rowNumber: i + 2, values: { "ipca-e": 0, ipca: 0, ipca15: 0, selic: 3 } })), warnings: [] };
const series: SelectedSeriesMap = { "ipca-e": { column: "ipca-e", representation: "monthly-percent" }, ipca: { column: "ipca", representation: "monthly-percent" }, "ipca-15": { column: "ipca15", representation: "monthly-percent" }, selic: { column: "selic", representation: "monthly-percent" } };

describe("cálculo por datas exatas", () => {
  it("separa a mudança de regime dentro de setembro", () => {
    const result = calculateExactInstallment({ nature: "tributaria", installment: { amount: 1000, dueDate: "2025-09-09" }, endDate: "2025-09-10", dataset, series });
    expect(result.lines).toHaveLength(2);
    expect(result.lines[0].rule.correction).toBe("selic");
    expect(result.lines[1].rule.interest).toBe("taxa-legal");
    expect(result.principal).toBeCloseTo(1000 * 1.03 ** (1 / 30), 10);
    expect(result.interest).toBeCloseTo(result.principal * 0.03 / 30, 10);
  });
  it("inclui dezembro de 2021 e muda para SELIC em janeiro", () => {
    const result = calculateExactInstallment({ nature: "tributaria", installment: { amount: 1000, dueDate: "2021-12-31" }, endDate: "2022-01-01", dataset, series });
    expect(result.lines[0].interestRate).toBeCloseTo(0.01 / 31, 12);
    expect(result.lines[1].interestRate).toBe(0);
  });
  it("bloqueia dados indispensáveis ausentes", () => {
    expect(() => calculateExactInstallment({ nature: "previdenciaria", installment: { amount: 100, dueDate: "2021-12-01" }, endDate: "2021-12-31", dataset, series })).toThrow(/poupança/);
    expect(() => calculateExactInstallment({ nature: "desapropriacao", installment: { amount: 100, dueDate: "2021-12-01" }, endDate: "2021-12-31", dataset, series })).toThrow(/desapropriação/);
  });
});
