import { describe, expect, it } from "vitest";
import { requiredMonths, requiredSeries } from "./requiredSeries";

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
  it("atribui cada série somente às competências correspondentes e usa IPCA-15 anterior", () => {
    const months = requiredMonths("tributaria", "2025-09-09", "2025-10-01");
    expect(months.selic).toEqual(["2025-09", "2025-10"]);
    expect(months.ipca).toEqual(["2025-09", "2025-10"]);
    expect(months["ipca-15"]).toEqual(["2025-08", "2025-09"]);
  });
});
