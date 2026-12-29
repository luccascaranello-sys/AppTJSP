import { describe, expect, it } from "vitest";
import { calculateExactInstallment } from "./exactCalculation";
import type { ParsedDataset } from "./types";
import type { SelectedSeriesMap } from "./monthlySeries";

const columns = ["Competência", "IPCA-E", "IPCA", "IPCA-15", "SELIC", "Poupança"];
const series: SelectedSeriesMap = Object.fromEntries([["ipca-e", "IPCA-E"], ["ipca", "IPCA"], ["ipca-15", "IPCA-15"], ["selic", "SELIC"], ["poupanca", "Poupança"]].map(([purpose, column]) => [purpose, { column, representation: "monthly-percent" }]));
const source = (rows: Array<[string, number, number, number, number, number]>): ParsedDataset => ({ fileName: "valores-ficticios.md", sheetName: "teste", headerRow: 1, dateColumn: 0, columns, warnings: [], records: rows.map(([month, ipcae, ipca, ipca15, selic, savings], index) => ({ month, rowNumber: index + 2, values: { "IPCA-E": ipcae, IPCA: ipca, "IPCA-15": ipca15, SELIC: selic, "Poupança": savings } })) });

describe("casos numéricos de aceitação com dados fictícios", () => {
  it("aplica a mudança de 1% para 0,5% em servidores no dia definido", () => {
    const dataset = source([["2001-07", 0, 0, 0, 0, 0], ["2001-08", 0, 0, 0, 0, 0]]);
    const result = calculateExactInstallment({ nature: "servidores", installment: { dueDate: "2001-07-31", amount: 3100 }, endDate: "2001-08-01", dataset, series });
    expect(result.interest).toBeCloseTo(3100 * (0.01 / 31 + 0.005 / 31), 10);
  });
  it("troca juros administrativos pela SELIC isolada em 11/01/2003", () => {
    const dataset = source([["2003-01", 0, 0, 0, 3.1, 0]]);
    const result = calculateExactInstallment({ nature: "geral", installment: { dueDate: "2003-01-10", amount: 3100 }, endDate: "2003-01-11", dataset, series });
    expect(result.interest).toBeCloseTo(3100 * 0.005 / 31, 10);
    expect(result.principal).toBeCloseTo(3100 * 1.031 ** (1 / 31), 10);
  });
  it("muda previdenciário e servidores para poupança em julho de 2009", () => {
    const dataset = source([["2009-06", 0, 0, 0, 0, 0], ["2009-07", 0, 0, 0, 0, 0.62]]);
    for (const nature of ["servidores", "previdenciaria"] as const) {
      const result = calculateExactInstallment({ nature, installment: { dueDate: "2009-06-30", amount: 3000 }, endDate: "2009-07-01", dataset, series });
      const june = nature === "servidores" ? 0.005 : 0.01;
      expect(result.interest).toBeCloseTo(3000 * (june / 30 + 0.0062 / 31), 10);
    }
  });
  it("usa taxa legal pela razão dos fatores e o IPCA-15 anterior", () => {
    const dataset = source([["2025-09", 0, 0, 0.5, 0, 0], ["2025-10", 0, 1, 0, 1.5, 0]]);
    const result = calculateExactInstallment({ nature: "tributaria", installment: { dueDate: "2025-10-01", amount: 1000 }, endDate: "2025-10-31", dataset, series });
    expect(result.principal).toBeCloseTo(1010, 10);
    expect(result.interest).toBeCloseTo(1010 * (1.015 / 1.005 - 1), 10);
  });
  it("usa piso zero quando a razão da taxa legal é inferior a um", () => {
    const dataset = source([["2025-09", 0, 0, 2, 0, 0], ["2025-10", 0, 0, 0, 1, 0]]);
    const result = calculateExactInstallment({ nature: "tributaria", installment: { dueDate: "2025-10-01", amount: 1000 }, endDate: "2025-10-31", dataset, series });
    expect(result.interest).toBe(0);
  });
  it("conta 29 de fevereiro nos juros compensatórios simples", () => {
    const dataset = source([["2020-02", 0, 0, 0, 0, 0], ["2020-03", 0, 0, 0, 0, 0]]);
    const result = calculateExactInstallment({ nature: "desapropriacao", installment: { dueDate: "2020-02-28", amount: 1000 }, endDate: "2020-03-01", dataset, series, expropriation: { kind: "common", taking: "direct", possessionDate: "2020-02-28", titleDate: "", endDate: "2020-03-01", offer: 400, award: 1000, lostProfitsProven: true, socialFunctionExclusion: false, annualRatePercent: 6 } });
    expect(result.interest).toBeCloseTo(680 * 0.06 * 3 / 366, 10);
  });
});
