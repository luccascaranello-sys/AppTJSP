import { describe, expect, it } from "vitest";
import { createMonthlyLookup, monthlyFactor, priorMonth } from "./monthlySeries";
import type { ParsedDataset } from "./types";

const data: ParsedDataset = { fileName: "synthetic.md", sheetName: "teste", headerRow: 1, dateColumn: 0, columns: ["Competência", "série"], records: [
  { month: "2023-12", rowNumber: 2, values: { "série": 100 } },
  { month: "2024-01", rowNumber: 3, values: { "série": 102 } },
], warnings: [] };

describe("normalização de séries mensais", () => {
  it("converte percentual, fator e número-índice", () => {
    expect(monthlyFactor(data, { column: "série", representation: "monthly-percent" }, "2024-01", "teste")).toBeCloseTo(2.02);
    expect(monthlyFactor(data, { column: "série", representation: "monthly-factor" }, "2024-01", "teste")).toBe(102);
    expect(monthlyFactor(data, { column: "série", representation: "index-level" }, "2024-01", "teste")).toBeCloseTo(1.02);
    expect(priorMonth("2024-01")).toBe("2023-12");
  });
  it("bloqueia lacuna de índice anterior", () => {
    expect(() => monthlyFactor(data, { column: "série", representation: "index-level" }, "2023-12", "teste")).toThrow(/base anterior/);
  });
  it("reutiliza índice de competências e rejeita duplicatas", () => {
    const lookup = createMonthlyLookup(data);
    const selected = { column: "série", representation: "index-level" as const };
    expect(monthlyFactor(data, selected, "2024-01", "teste", lookup)).toBe(monthlyFactor(data, selected, "2024-01", "teste"));
    expect(() => createMonthlyLookup({ ...data, records: [...data.records, data.records[0]] })).toThrow(/competência duplicada/);
  });
});
