import { describe, expect, it } from "vitest";
import { dailyIntervalFactor } from "./dailySeries";
import { calculateExactInstallment } from "./exactCalculation";
import type { ParsedDataset } from "./types";

describe("séries diárias", () => {
  it("compõe fatores diários e soma taxas simples", () => {
    const daily = { selic: { "2022-01-01": 1.001, "2022-01-02": 1.002 } };
    expect(dailyIntervalFactor(daily, "selic", "2022-01-01", "2022-01-02")).toBeCloseTo(1.001 * 1.002, 12);
    expect(dailyIntervalFactor(daily, "selic", "2022-01-01", "2022-01-02", "simple")).toBeCloseTo(1.003, 12);
    expect(() => dailyIntervalFactor(daily, "selic", "2022-01-01", "2022-01-03")).toThrow(/2022-01-03/);
  });
  it("prefere os dias disponíveis aos valores mensais e não preenche lacunas", () => {
    const dataset: ParsedDataset = { fileName: "synthetic", sheetName: "teste", dateColumn: 0, headerRow: 1, columns: ["Competência", "SELIC"], records: [{ month: "2022-01", rowNumber: 2, values: { SELIC: 20 } }], warnings: [] };
    const input = { nature: "tributaria" as const, installment: { amount: 1000, dueDate: "2022-01-01" }, endDate: "2022-01-02", dataset, series: { selic: { column: "SELIC", representation: "monthly-percent" as const } }, dailySeries: { selic: { "2022-01-01": 1.001, "2022-01-02": 1.002 } } };
    expect(calculateExactInstallment(input).principal).toBeCloseTo(1000 * 1.001 * 1.002, 10);
    expect(() => calculateExactInstallment({ ...input, endDate: "2022-01-03" })).toThrow(/2022-01-03/);
  });
});
