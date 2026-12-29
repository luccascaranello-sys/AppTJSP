import { describe, expect, it } from "vitest";
import { parseExpropriationDraft } from "./expropriationInput";
import type { ExpropriationDraft } from "../components/ExpropriationFields";

const valid: ExpropriationDraft = { kind: "common", taking: "indirect", possessionDate: "2020-01-01", titleDate: "2020-02-01", offer: "40.000,00", award: "100.000,00", lostProfits: "yes", socialExclusion: "no", annualRate: "5,5" };
describe("entrada da desapropriação", () => {
  it("lê valores brasileiros e decisões declaradas", () => {
    expect(parseExpropriationDraft(valid, "2021-12-31")).toMatchObject({ offer: 40000, award: 100000, annualRatePercent: 5.5, lostProfitsProven: true, socialFunctionExclusion: false });
  });
  it("bloqueia ausência de dados e taxa acima do limite", () => {
    expect(() => parseExpropriationDraft({ ...valid, lostProfits: "" }, "2021-12-31")).toThrow(/todos os dados/);
    expect(() => parseExpropriationDraft({ ...valid, annualRate: "6,01" }, "2021-12-31")).toThrow(/6%/);
  });
});
