import { describe, expect, it } from "vitest";
import { legalRate, prorateMonthlyFactor, prorateSimpleMonthlyRate } from "./dailyMath";

describe("proporcionalidade diária", () => {
  it("recompõe um fator mensal ao dividir o mês", () => {
    expect(prorateMonthlyFactor(1.03, 9, 30) * prorateMonthlyFactor(1.03, 21, 30)).toBeCloseTo(1.03, 12);
  });
  it("rateia taxa simples pelos dias reais do mês", () => {
    expect(prorateSimpleMonthlyRate(0.01, 14, 28)).toBeCloseTo(0.005, 12);
    expect(prorateSimpleMonthlyRate(0.01, 1, 29)).toBeCloseTo(0.01 / 29, 12);
  });
  it("aplica a razão dos fatores e limita a taxa legal a zero", () => {
    expect(legalRate(1.02, 1.005)).toBeCloseTo(1.02 / 1.005 - 1, 12);
    expect(legalRate(1.001, 1.005)).toBe(0);
    expect(() => legalRate(1, 0)).toThrow();
  });
});
