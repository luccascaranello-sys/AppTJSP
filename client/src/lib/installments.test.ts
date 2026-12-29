import { describe, expect, it } from "vitest";
import { allocateToDates, calculateInstallments, earliestDueDate } from "./installments";
import { requiredSeries } from "./requiredSeries";
import type { ParsedDataset } from "./types";

describe("parcelas com vencimentos exatos", () => {
  it("rateia igualmente, preservando o total sem arredondar cada fração", () => {
    const result = allocateToDates(100, ["2022-01-02", "2022-01-10", "2022-01-20"]);
    expect(result.reduce((sum, entry) => sum + entry.amount, 0)).toBe(100);
    expect(result[1].dueDate).toBe("2022-01-10");
  });
  it("exige índices somente a partir do vencimento mais antigo, mesmo fora de ordem", () => {
    const start = earliestDueDate("2021-01-01", "2022-03-31", ["2022-03-20", "2022-01-15"]);
    expect(start).toBe("2022-01-15");
    expect(requiredSeries("servidores", start, "2022-03-31")).toEqual(["selic"]);
    expect(() => earliestDueDate("2021-01-01", "2022-03-31", ["2020-12-31"])).toThrow(/período informado/);
    expect(() => earliestDueDate("2021-01-01", "2022-03-31", [""])).toThrow(/período informado/);
  });
  it("calcula cada vencimento a partir de sua própria data", () => {
    const dataset: ParsedDataset = { fileName: "synthetic.md", sheetName: "teste", dateColumn: 0, headerRow: 1, columns: ["Competência", "SELIC"], warnings: [], records: [{ month: "2022-01", rowNumber: 2, values: { SELIC: 3.1 } }] };
    const result = calculateInstallments({ nature: "tributaria", endDate: "2022-01-31", dataset, series: { selic: { column: "SELIC", representation: "monthly-percent" } }, installments: [{ amount: 100, dueDate: "2022-01-01" }, { amount: 100, dueDate: "2022-01-31" }] });
    expect(result.installments[0].principal).toBeCloseTo(103.1, 9);
    expect(result.installments[1].principal).toBeCloseTo(100 * 1.031 ** (1 / 31), 9);
    expect(result.total).toBeCloseTo(result.installments[0].total + result.installments[1].total, 9);
  });
});
