import { describe, expect, it } from "vitest";
import { compensatoryInterest, type ExpropriationCase } from "./expropriation";

const sample: ExpropriationCase = { kind: "common", possessionDate: "2023-12-31", titleDate: "2023-12-01", endDate: "2024-01-01", offer: 40_000, award: 100_000, lostProfitsProven: true, socialFunctionExclusion: false, annualRatePercent: 6 };

describe("juros compensatórios de desapropriação", () => {
  it("usa a diferença entre valor fixado e oferta, com os dias de cada ano", () => {
    const result = compensatoryInterest(sample);
    expect(result.base).toBe(60_000);
    expect(result.lines.map((line) => [line.days, line.daysInYear])).toEqual([[1, 365], [1, 366]]);
    expect(result.total).toBeCloseTo(60_000 * 0.06 * (1 / 365 + 1 / 366), 10);
  });
  it("não presume incidência se houver exclusão ou faltar prova", () => {
    expect(compensatoryInterest({ ...sample, lostProfitsProven: false }).total).toBe(0);
    expect(compensatoryInterest({ ...sample, socialFunctionExclusion: true }).total).toBe(0);
  });
  it("recusa taxa superior a 6% na desapropriação comum", () => {
    expect(() => compensatoryInterest({ ...sample, annualRatePercent: 6.01 })).toThrow(/limite/);
  });
});
