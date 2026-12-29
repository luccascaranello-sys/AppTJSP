import { describe, expect, it } from "vitest";
import { buildExactMinute } from "./exactMinute";

it("descreve dados e trechos efetivamente calculados", () => {
  const text = buildExactMinute({ nature: "servidores", start: "2021-12-31", end: "2022-01-01", source: "tabela.md", series: { selic: { column: "SELIC mensal", representation: "monthly-percent" } }, installments: [{ dueDate: "2022-01-01", original: 100, principal: 101, interest: 0, total: 101, lines: [{ from: "2022-01-01", to: "2022-01-01", rule: { correction: "selic", interest: "none" }, factor: 1.01, interestRate: 0, interestBase: 0, correction: 1, interest: 0, principal: 101 }] }] });
  expect(text).toContain("servidores e empregados públicos");
  expect(text).toContain("01/01/2022");
  expect(text).toContain("sem juros separados");
  expect(text).toContain("tabela.md");
});
