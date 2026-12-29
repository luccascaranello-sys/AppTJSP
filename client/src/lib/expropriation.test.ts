import { describe, expect, it } from "vitest";
import { compensationCoverageStart, compensatoryInterest, type ExpropriationCase } from "./expropriation";

const sample: ExpropriationCase = { kind: "common", taking: "direct", possessionDate: "2023-12-31", titleDate: "", endDate: "2024-01-01", offer: 40_000, award: 100_000, lostProfitsProven: true, socialFunctionExclusion: false, annualRatePercent: 6 };

describe("juros compensatórios de desapropriação", () => {
  it("usa a diferença entre valor fixado e 80% da oferta, com os dias de cada ano", () => {
    const result = compensatoryInterest(sample);
    expect(result.base).toBe(68_000);
    expect(result.lines.map((line) => [line.days, line.daysInYear])).toEqual([[1, 365], [1, 366]]);
    expect(result.total).toBeCloseTo(68_000 * 0.06 * (1 / 365 + 1 / 366), 10);
  });
  it("não presume incidência se houver exclusão ou faltar prova", () => {
    expect(compensatoryInterest({ ...sample, lostProfitsProven: false }).total).toBe(0);
    expect(compensatoryInterest({ ...sample, socialFunctionExclusion: true }).total).toBe(0);
  });
  it("recusa taxa superior a 6% na desapropriação comum", () => {
    expect(() => compensatoryInterest({ ...sample, annualRatePercent: 6.01 })).toThrow(/limite/);
  });
  it("antecipa a cobertura somente quando os compensatórios podem incidir antes de 2022", () => {
    const early = { ...sample, possessionDate: "2021-11-15", titleDate: "2021-11-01", endDate: "2022-02-01" };
    expect(compensationCoverageStart("2022-01-15", early)).toBe("2021-11-15");
    expect(compensationCoverageStart("2022-01-15", { ...early, lostProfitsProven: false })).toBe("2022-01-15");
    expect(compensationCoverageStart("2024-01-01", sample)).toBe("2024-01-01");
  });
  it("considera a aquisição posterior apenas para desapropriação indireta", () => {
    const input = { ...sample, possessionDate: "2020-01-01", titleDate: "2020-02-01", endDate: "2020-02-01" };
    expect(compensatoryInterest(input).lines[0].from).toBe("2020-01-01");
    expect(compensatoryInterest({ ...input, taking: "indirect" }).lines[0].from).toBe("2020-02-01");
    expect(() => compensatoryInterest({ ...input, taking: "indirect", titleDate: "" })).toThrow(/datas/);
  });
});
