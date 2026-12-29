import { describe, expect, it } from "vitest";
import { requiredSeries } from "./requiredSeries";

describe("séries necessárias ao período", () => {
  it("reconhece SELIC isolada sem IPCA-E no período administrativo", () => {
    expect(requiredSeries("geral", "2003-01-11", "2009-06-30")).toEqual(["selic"]);
  });
  it("inclui ambos regimes na transição de setembro de 2025", () => {
    expect(requiredSeries("servidores", "2025-09-09", "2025-09-10")).toEqual(["selic", "ipca", "ipca-15"]);
  });
  it("exige poupança ao cobrir o período aplicável", () => {
    expect(requiredSeries("servidores", "2009-06-30", "2009-07-01")).toEqual(["ipca-e", "poupanca"]);
  });
});
