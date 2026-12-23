import { describe, expect, it } from "vitest";
import { aggregateCalculationRows, allocateEqually, countCombinedMonthlyRows, calculate, combineCalculationResults, monthsBetween, parseBrazilianAmount, validateInputs } from "./calculator";
import type { CalculationInput, ParsedDataset } from "./types";

const sampleDataset: ParsedDataset = {
  fileName: "exemplo-local.xlsx",
  sheetName: "Tabela",
  headerRow: 1,
  dateColumn: 0,
  columns: ["Mês", "Fator correção", "Juros mensais"],
  warnings: [],
  records: [
    { month: "2024-01", values: { "Fator correção": 1.1, "Juros mensais": 1 }, rowNumber: 2 },
    { month: "2024-02", values: { "Fator correção": 1.05, "Juros mensais": 1 }, rowNumber: 3 },
  ],
};

function configuredInput(overrides: Partial<CalculationInput> = {}): CalculationInput {
  return {
    originalAmount: 100,
    startDate: "2024-01-01",
    endDate: "2024-02-29",
    nature: "geral",
    profile: {
      nature: "geral",
      monthPolicy: "full-months-only",
      roundingPolicy: "full-precision",
      reviewedAdditionalCharges: true,
      segments: [{
        id: "base",
        label: "Regra de teste explícita",
        fromMonth: "",
        toMonth: "",
        correctionColumn: "Fator correção",
        correctionFormat: "monthly-factor",
        interestColumn: "Juros mensais",
        interestFormat: "monthly-percent",
        interestMethod: "simple",
        interestBase: "original",
        additionalCharges: [],
      }],
    },
    dataset: sampleDataset,
    ...overrides,
  };
}

describe("validação e motor da conta", () => {
  it("agrega linhas de competências distintas por mês e regime sem perder os totais", () => {
    const base = calculate(configuredInput()).rows[0];
    const second = {
      ...base,
      principalBefore: base.principalBefore * 2,
      correctionAmount: base.correctionAmount * 2,
      correctedPrincipal: base.correctedPrincipal * 2,
      interestAmount: base.interestAmount * 2,
      accruedInterest: base.accruedInterest * 2,
      accumulated: base.accumulated * 2,
    };
    const grouped = new Map();
    aggregateCalculationRows(grouped, [base]);
    aggregateCalculationRows(grouped, [second]);
    expect(grouped.size).toBe(1);
    const row = [...grouped.values()][0];
    expect(row.principalBefore).toBeCloseTo(base.principalBefore * 3, 10);
    expect(row.correctedPrincipal).toBeCloseTo(base.correctedPrincipal * 3, 10);
    expect(row.correctionFactor).toBeCloseTo(base.correctionFactor, 10);
    expect(row.interestAmount).toBeCloseTo(base.interestAmount * 3, 10);
    expect(row.installmentLabel).toBe("Competências consolidadas");
  });

  it("rateia valor único igualmente entre competências e ajusta a última fração para preservar o total", () => {
    const allocations = allocateEqually(100, 3);
    expect(allocations).toHaveLength(3);
    expect(allocations[0]).toBeCloseTo(100 / 3, 12);
    expect(allocations[2]).toBeCloseTo(100 / 3, 12);
    expect(allocations.reduce((sum, value) => sum + value, 0)).toBe(100);
    const thirteenMonths = allocateEqually(1000, 13);
    expect(thirteenMonths.reduce((sum, value) => sum + value, 0)).toBe(1000);
    expect(() => allocateEqually(100, 0)).toThrow(/ao menos uma competência/i);
  });

  it("interpreta valores em formato brasileiro sem confundir milhar e centavos", () => {
    expect(parseBrazilianAmount("R$ 12.345,67")).toBe(12345.67);
    expect(parseBrazilianAmount("250,00")).toBe(250);
    expect(parseBrazilianAmount("1.234")).toBe(1234);
    expect(Number.isNaN(parseBrazilianAmount("12.34,56"))).toBe(true);
    expect(Number.isNaN(parseBrazilianAmount("1.23.456,78"))).toBe(true);
    expect(Number.isNaN(parseBrazilianAmount("12.34"))).toBe(true);
    expect(Number.isNaN(parseBrazilianAmount("1000.000"))).toBe(true);
  });

  it("exige valor positivo e datas válidas em ordem", () => {
    expect(validateInputs("0", "2024-01-01", "2024-01-01")).toContain("Informe um valor inicial maior que zero no formato brasileiro (ex.: 1.234,56).");
    expect(validateInputs("10", "2024-02-30", "2024-03-01")).toContain("Informe um termo inicial válido.");
    expect(validateInputs("10", "2024-03-01", "2024-02-29")).toContain("O termo final deve ser igual ou posterior ao termo inicial.");
    expect(validateInputs("10,50", "2024-02-29", "2024-02-29")).toEqual([]);
    expect(validateInputs("12.34,56", "2024-01-01", "2024-01-01")).toContain("Informe um valor inicial maior que zero no formato brasileiro (ex.: 1.234,56).");
    expect(validateInputs("10.000.000.000,00", "2024-01-01", "2024-01-01")).toEqual([]);
    expect(validateInputs("10.000.000.000,01", "2024-01-01", "2024-01-01").join(" ")).toContain("R$ 10.000.000.000,00");
    expect(validateInputs("90.071.992.547.410,00", "2024-01-01", "2024-01-01").join(" ")).toContain("R$ 10.000.000.000,00");
    expect(validateInputs("10", "0001-01-01", "0001-02-01")).toEqual([]);
  });

  it("calcula correção e juros simples com séries explicitamente mapeadas", () => {
    const result = calculate(configuredInput());
    expect(result.correctedPrincipal).toBeCloseTo(115.5, 8);
    expect(result.interestTotal).toBeCloseTo(2, 8);
    expect(result.total).toBeCloseTo(117.5, 8);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].correctionAmount).toBeCloseTo(10, 8);
    expect(result.rows[1].correctionAmount).toBeCloseTo(5.5, 8);
    expect(result.rows[1].accumulated).toBeCloseTo(117.5, 8);
    expect(result.source).toEqual({ fileName: "exemplo-local.xlsx", sheetName: "Tabela", headerRow: 1, dateColumnName: "Mês" });
    expect(result.roundingLabel).toContain("Sem arredondamento intermediário");
  });

  it("preserva a série, o formato, a taxa, o método e a base de cada encargo adicional", () => {
    const input = configuredInput();
    const segment = input.profile.segments[0];
    const result = calculate({
      ...input,
      profile: {
        ...input.profile,
        segments: [{
          ...segment,
          additionalCharges: [{
            id: "compensatorios",
            label: "Juros compensatórios",
            fromMonth: "",
            toMonth: "",
            column: "Juros mensais",
            format: "monthly-percent",
            method: "compound",
            base: "corrected",
          }],
        }],
      },
    });
    expect(result.rows[0].charges[0]).toMatchObject({
      label: "Juros compensatórios",
      series: "Juros mensais",
      format: "monthly-percent",
      method: "compound",
      base: "corrected",
      rate: 0.01,
      amount: 1.1,
      accrued: 1.1,
    });
    expect(result.rows[1].charges[0].accrued).toBeCloseTo(2.266, 8);
  });

  it("não extrapola planilha ausente e interrompe com a competência faltante", () => {
    const input = configuredInput({
      dataset: { ...sampleDataset, records: sampleDataset.records.slice(0, 1) },
    });
    expect(() => calculate(input)).toThrow(/não cobre 02\/2024/i);
  });

  it("exige linha-base anterior quando uma série é configurada como número-índice", () => {
    const input = configuredInput({
      profile: {
        ...configuredInput().profile,
        segments: [{ ...configuredInput().profile.segments[0], correctionFormat: "index-level" }],
      },
    });
    expect(() => calculate(input)).toThrow(/mês-base anterior/i);
  });

  it("bloqueia perfis que violem as convenções técnicas fixas ou não revisem encargos", () => {
    expect(() => calculate(configuredInput({ profile: { ...configuredInput().profile, monthPolicy: "" } }))).toThrow(/competências-calendário completas/i);
    expect(() => calculate(configuredInput({ profile: { ...configuredInput().profile, roundingPolicy: "" } }))).toThrow(/precisão integral/i);
    expect(() => calculate(configuredInput({ profile: { ...configuredInput().profile, reviewedAdditionalCharges: false } }))).toThrow(/encargos adicionais/i);
  });

  it("exclui meses parciais de fronteira, bloqueia intervalo sem mês completo e preserva precisão intermediária", () => {
    const input = configuredInput();
    const result = calculate({
      ...input,
      originalAmount: 0.01,
      startDate: "2024-01-01",
      endDate: "2024-01-31",
      dataset: {
        ...sampleDataset,
        records: [{ month: "2024-01", values: { "Fator correção": 1, "Juros mensais": -50 }, rowNumber: 2 }],
      },
    });
    expect(result.interestTotal).toBe(-0.005);
    expect(result.total).toBe(0.005);
    expect(result.policyLabel).toContain("Somente competências-calendário completas");
    expect(() => calculate({ ...input, startDate: "2024-01-15", endDate: "2024-01-31" })).toThrow(/não contém competência-calendário completa/i);
  });

  it("preserva resolução de centavos em 2.400 competências sem impor teto de linhas", () => {
    const records = Array.from({ length: 2400 }, (_, index) => {
      const date = new Date(0);
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCFullYear(2000, index, 1);
      const month = `${String(date.getUTCFullYear()).padStart(4, "0")}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
      return { month, values: { "Fator correção": 1, "Juros mensais": 0 }, rowNumber: index + 2 };
    });
    const longInput = configuredInput({
      originalAmount: 9_000_000_000,
      startDate: "2000-01-01",
      endDate: "2199-12-31",
      dataset: { ...sampleDataset, records },
    });
    const longResult = calculate(longInput);
    expect(longResult.rows).toHaveLength(2400);
    expect(longResult.total).toBe(9_000_000_000);
    const combined = combineCalculationResults([
      { label: "Parcela longa", result: longResult },
      { label: "Parcela adicional", result: calculate(configuredInput()) },
    ]);
    expect(combined.rows).toHaveLength(2402);

    const overflowInput = configuredInput({
      originalAmount: 9_999_999_999.99,
      startDate: "2024-01-01",
      endDate: "2024-01-31",
      dataset: {
        ...sampleDataset,
        records: [{ month: "2024-01", values: { "Fator correção": 1.01, "Juros mensais": 0 }, rowNumber: 2 }],
      },
    });
    expect(() => calculate(overflowInput)).toThrow(/teto técnico de R\$ 10\.000\.000\.000,00/);
  });

  it("não impõe limite artificial de quantidade de competências ou períodos", () => {
    const longPeriod = { startDate: "1800-01-01", endDate: "2101-12-31" };
    expect(monthsBetween(longPeriod.startDate, longPeriod.endDate)).toHaveLength(3624);
    expect(countCombinedMonthlyRows([longPeriod], "full-months-only")).toBe(3624);
    expect(countCombinedMonthlyRows([
      longPeriod,
      { startDate: "2024-01-01", endDate: "2024-01-31" },
    ], "full-months-only")).toBe(3625);
  });
});
