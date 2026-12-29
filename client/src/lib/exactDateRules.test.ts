import { describe, expect, it } from "vitest";
import { rulesOnDate } from "./exactDateRules";

describe("regras por natureza e data exata", () => {
  it("muda o regime constitucional nas datas acordadas", () => {
    expect(rulesOnDate("tributaria", "2021-12-31")).toEqual({ correction: "ipca-e", interest: "1-percent-month" });
    expect(rulesOnDate("tributaria", "2022-01-01")).toEqual({ correction: "selic", interest: "none" });
    expect(rulesOnDate("tributaria", "2025-09-09")).toEqual({ correction: "selic", interest: "none" });
    expect(rulesOnDate("tributaria", "2025-09-10")).toEqual({ correction: "ipca", interest: "taxa-legal" });
  });
  it("respeita as transições de servidores e da regra administrativa", () => {
    expect(rulesOnDate("servidores", "2001-07-31").interest).toBe("1-percent-month");
    expect(rulesOnDate("servidores", "2001-08-01").interest).toBe("0.5-percent-month");
    expect(rulesOnDate("servidores", "2009-07-01").interest).toBe("poupanca");
    expect(rulesOnDate("geral", "2003-01-10").correction).toBe("ipca-e");
    expect(rulesOnDate("geral", "2003-01-11")).toEqual({ correction: "selic", interest: "none" });
    expect(rulesOnDate("geral", "2009-07-01")).toEqual({ correction: "ipca-e", interest: "poupanca" });
  });
  it("recusa datas inexistentes", () => {
    expect(() => rulesOnDate("tributaria", "2025-02-29")).toThrow();
    expect(() => rulesOnDate("tributaria", "2025-13-01")).toThrow();
  });
});
