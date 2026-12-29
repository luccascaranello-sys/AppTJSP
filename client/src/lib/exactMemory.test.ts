import { describe, expect, it } from "vitest";
import { exactMemoryCsv } from "./exactMemory";

describe("memorial CSV", () => {
  it("inclui datas, série e protege campos que começam com fórmula", () => {
    const csv = exactMemoryCsv({ nature: "tributaria", source: "=arquivo", endDate: "2022-01-01", series: { selic: { column: "+SELIC", representation: "monthly-percent" } }, installments: [{ dueDate: "2022-01-01", original: 100, principal: 101, interest: 0, total: 101, lines: [{ from: "2022-01-01", to: "2022-01-01", rule: { correction: "selic", interest: "none" }, factor: 1.01, interestRate: 0, interestBase: 0, correction: 1, interest: 0, principal: 101 }] }] });
    expect(csv).toContain("2022-01-01");
    expect(csv).toContain("'=arquivo");
    expect(csv).toContain("'+SELIC");
    expect(csv).toContain('"1,01"');
  });
});
