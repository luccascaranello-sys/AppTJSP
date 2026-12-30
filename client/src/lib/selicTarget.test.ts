import { describe, expect, it } from "vitest";
import { ensureTargetCoverage, parseTargetRows, savingsPeriodStart, savingsRate, targetAt, targetRowsFromPdf } from "./selicTarget";
import { calculateExactInstallment } from "./exactCalculation";
import type { ParsedDataset } from "./types";

const table = parseTargetRows([
  ["Início", "Fim", "Meta SELIC % a.a."],
  ["01/01/2012", "19/05/2012", "8,50"],
  ["20/05/2012", "31/12/2021", "9,00"],
], "metas.md");
const dataset: ParsedDataset = { fileName: "índices.md", sheetName: "teste", headerRow: 1, dateColumn: 0, columns: ["Data", "IPCA-E"], warnings: [], records: ["2012-04", "2012-05", "2012-06"].map((month, i) => ({ month, rowNumber: i + 2, values: { "IPCA-E": 0 } })) };
const series = { "ipca-e": { column: "IPCA-E", representation: "monthly-percent" as const } };

describe("meta SELIC e juros da poupança", () => {
  it("aplica o limite exato de 8,5%", () => {
    expect(savingsRate(8.5)).toBeCloseTo(((1.085 ** (1 / 12)) - 1) * 0.7, 12);
    expect(savingsRate(8.5001)).toBe(0.005);
    expect(savingsRate(8)).toBeCloseTo(((1.08 ** (1 / 12)) - 1) * 0.7, 12);
  });
  it("recusa períodos faltantes e sobrepostos", () => {
    expect(() => targetAt(table, "2011-12-31")).toThrow(/Falta meta/);
    expect(() => ensureTargetCoverage({ ...table, periods: [table.periods[0]] }, "2012-05-01", "2012-05-20")).toThrow(/Falta meta/);
    expect(() => parseTargetRows([["início", "fim", "meta selic"], ["01/01/2020", "31/01/2020", "8"], ["31/01/2020", "01/02/2020", "9"]], "x.md")).toThrow(/sobrepostos/);
  });
  it("lê a meta na coluna correta em PDF com a data da reunião", () => {
    const rows = targetRowsFromPdf([{ items: [
      { text: "Meta Selic % a.a.", x: 200, y: 200, width: 20 },
      { text: "02/05/2012", x: 10, y: 100, width: 20 }, { text: "04/05/2012", x: 70, y: 100, width: 20 },
      { text: "19/05/2012", x: 120, y: 100, width: 20 }, { text: "8,50", x: 200, y: 100, width: 20 }, { text: "8,40", x: 300, y: 100, width: 20 },
    ] }]);
    expect(parseTargetRows(rows, "meta.pdf").periods).toEqual([{ from: "2012-05-04", to: "2012-05-19", annualPercent: 8.5 }]);
  });
  it("aceita cabeçalho largo alinhado pela esquerda e rejeita SELIC efetiva", () => {
    const rows = targetRowsFromPdf([{ items: [
      { text: "Meta Selic % a.a.", x: 270, y: 200, width: 95 },
      { text: "01/01/2012", x: 50, y: 100, width: 60 }, { text: "19/05/2012", x: 150, y: 100, width: 60 }, { text: "8,50", x: 270, y: 100, width: 20 },
    ] }]);
    expect(parseTargetRows(rows, "x.pdf").periods[0].annualPercent).toBe(8.5);
    expect(() => parseTargetRows([["Início", "Fim", "Meta SELIC", "SELIC efetiva"], ["01/01/2012", "19/05/2012", "8,5", "8,4"]], "x.md", 3)).toThrow(/não a meta/);
  });
  it("usa a data da parcela e trata dia 31 como acordado", () => {
    expect(savingsPeriodStart("2012-05-10", "2012-06-09")).toBe("2012-05-10");
    expect(savingsPeriodStart("2012-05-10", "2012-06-10")).toBe("2012-06-10");
    expect(savingsPeriodStart("2020-01-31", "2020-02-29")).toBe("2020-01-31");
    expect(savingsPeriodStart("2020-01-31", "2020-03-01")).toBe("2020-03-01");
    expect(savingsPeriodStart("2020-01-29", "2020-03-01")).toBe("2020-03-01");
    expect(savingsPeriodStart("2019-01-30", "2019-03-01")).toBe("2019-03-01");
  });
  it("divide a transição de 2012 e conserva a meta do começo do período", () => {
    const result = calculateExactInstallment({ nature: "servidores", installment: { dueDate: "2012-05-01", amount: 3100 }, endDate: "2012-05-31", dataset, series, selicTarget: table });
    expect(result.interest).toBeCloseTo(3100 * (0.005 * 3 / 31 + savingsRate(8.5) * 28 / 31), 10);
    expect(result.lines.map((line) => line.from)).toEqual(["2012-05-01", "2012-05-04"]);
    expect(result.lines[1].targetPercent).toBe(8.5);
  });
});
