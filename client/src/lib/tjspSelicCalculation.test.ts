import { describe, expect, it } from "vitest";
import { calculateWithTjspSelicMethod } from "./tjspSelicCalculation";
import { TJSP_SELIC_CUMULATIVE_COLUMN, TJSP_SELIC_MONTHLY_COLUMN } from "./tjspMarkdown";
import type { CalculationInput } from "./types";

function makeInput(overrides: Partial<CalculationInput> = {}): CalculationInput {
  const dataset = {
    fileName: "selic-oficial.md",
    sheetName: "SELIC acumulada TJSP",
    headerRow: 1,
    dateColumn: 0,
    columns: ["Competência", TJSP_SELIC_MONTHLY_COLUMN, TJSP_SELIC_CUMULATIVE_COLUMN],
    records: [
      { month: "2022-01", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.77, [TJSP_SELIC_CUMULATIVE_COLUMN]: 0.77 }, rowNumber: 1 },
      { month: "2022-02", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.73, [TJSP_SELIC_CUMULATIVE_COLUMN]: 1.5 }, rowNumber: 2 },
      { month: "2022-03", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.76, [TJSP_SELIC_CUMULATIVE_COLUMN]: 2.26 }, rowNumber: 3 },
    ],
    warnings: [],
  };
  const profile = {
    nature: "geral" as const,
    monthPolicy: "full-months-only" as const,
    roundingPolicy: "full-precision" as const,
    reviewedAdditionalCharges: true,
    segments: [{
      id: "ec113-original",
      label: "SELIC única",
      fromMonth: "2022-01",
      toMonth: "2022-03",
      correctionColumn: TJSP_SELIC_MONTHLY_COLUMN,
      correctionFormat: "monthly-percent" as const,
      interestColumn: "",
      interestFormat: "none" as const,
      interestMethod: "simple" as const,
      interestBase: "original" as const,
      additionalCharges: [],
      correctionLabel: "SELIC — índice único",
      normativeBasis: "EC nº 113/2021, art. 3º.",
      interpretationCaveat: "SELIC única.",
    }],
  };
  return {
    originalAmount: 1000,
    startDate: "2022-01-01",
    endDate: "2022-03-31",
    nature: "geral",
    profile,
    dataset,
    ...overrides,
  };
}

describe("cálculo SELIC pela diferença de acumulados do TJSP", () => {
  it("aplica a diferença acumulada sem capitalizar as variações mensais", () => {
    const result = calculateWithTjspSelicMethod(makeInput());
    expect(result.correctedPrincipal).toBeCloseTo(1022.6, 10);
    expect(result.total).toBeCloseTo(1022.6, 10);
    expect(result.rows[0].correctionRate).toBeCloseTo(0.0077, 10);
    expect(result.rows[0].correctionAmount).toBeCloseTo(7.7, 10);
    expect(result.rows[1].correctionRate).toBeCloseTo(0.0073, 10);
    expect(result.rows[1].correctionAmount).toBeCloseTo(7.3, 10);
    expect(result.rows[2].correctionRate).toBeCloseTo(0.0076, 10);
    expect(result.rows[2].correctionAmount).toBeCloseTo(7.6, 10);
    expect(result.rows[2].correctionFactor).not.toBeCloseTo(1.0076, 8);
  });

  it("usa o acumulado da competência inicial como base e não inclui essa competência no intervalo", () => {
    const input = makeInput({
      startDate: "2022-02-01",
      endDate: "2022-02-28",
      dataset: {
        ...makeInput().dataset,
        records: [makeInput().dataset.records[0], makeInput().dataset.records[1]],
      },
    });
    const result = calculateWithTjspSelicMethod(input);
    expect(result.correctedPrincipal).toBeCloseTo(1000, 10);
    expect(result.rows[0].correctionRate).toBe(0);
  });

  it("reproduz o exemplo oficial do TJSP: março/2023 a agosto/2025 = 28,19%", () => {
    const records = [
      { month: "2023-02", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.92, [TJSP_SELIC_CUMULATIVE_COLUMN]: 13.62 }, rowNumber: 1 },
      { month: "2023-03", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.92, [TJSP_SELIC_CUMULATIVE_COLUMN]: 14.54 }, rowNumber: 2 },
      { month: "2023-04", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 1.17, [TJSP_SELIC_CUMULATIVE_COLUMN]: 15.71 }, rowNumber: 3 },
      { month: "2023-05", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.92, [TJSP_SELIC_CUMULATIVE_COLUMN]: 16.63 }, rowNumber: 4 },
      { month: "2023-06", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 1.12, [TJSP_SELIC_CUMULATIVE_COLUMN]: 17.75 }, rowNumber: 5 },
      { month: "2023-07", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 1.07, [TJSP_SELIC_CUMULATIVE_COLUMN]: 18.82 }, rowNumber: 6 },
      { month: "2023-08", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 1.07, [TJSP_SELIC_CUMULATIVE_COLUMN]: 19.89 }, rowNumber: 7 },
      { month: "2023-09", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 1.14, [TJSP_SELIC_CUMULATIVE_COLUMN]: 21.03 }, rowNumber: 8 },
      { month: "2023-10", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.97, [TJSP_SELIC_CUMULATIVE_COLUMN]: 22.00 }, rowNumber: 9 },
      { month: "2023-11", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 1.00, [TJSP_SELIC_CUMULATIVE_COLUMN]: 23.00 }, rowNumber: 10 },
      { month: "2023-12", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.92, [TJSP_SELIC_CUMULATIVE_COLUMN]: 23.92 }, rowNumber: 11 },
      { month: "2024-01", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.89, [TJSP_SELIC_CUMULATIVE_COLUMN]: 24.81 }, rowNumber: 12 },
      { month: "2024-02", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.97, [TJSP_SELIC_CUMULATIVE_COLUMN]: 25.78 }, rowNumber: 13 },
      { month: "2024-03", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.80, [TJSP_SELIC_CUMULATIVE_COLUMN]: 26.58 }, rowNumber: 14 },
      { month: "2024-04", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.83, [TJSP_SELIC_CUMULATIVE_COLUMN]: 27.41 }, rowNumber: 15 },
      { month: "2024-05", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.89, [TJSP_SELIC_CUMULATIVE_COLUMN]: 28.30 }, rowNumber: 16 },
      { month: "2024-06", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.83, [TJSP_SELIC_CUMULATIVE_COLUMN]: 29.13 }, rowNumber: 17 },
      { month: "2024-07", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.79, [TJSP_SELIC_CUMULATIVE_COLUMN]: 29.92 }, rowNumber: 18 },
      { month: "2024-08", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.91, [TJSP_SELIC_CUMULATIVE_COLUMN]: 30.83 }, rowNumber: 19 },
      { month: "2024-09", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.87, [TJSP_SELIC_CUMULATIVE_COLUMN]: 31.70 }, rowNumber: 20 },
      { month: "2024-10", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.84, [TJSP_SELIC_CUMULATIVE_COLUMN]: 32.54 }, rowNumber: 21 },
      { month: "2024-11", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.93, [TJSP_SELIC_CUMULATIVE_COLUMN]: 33.47 }, rowNumber: 22 },
      { month: "2024-12", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.79, [TJSP_SELIC_CUMULATIVE_COLUMN]: 34.26 }, rowNumber: 23 },
      { month: "2025-01", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.93, [TJSP_SELIC_CUMULATIVE_COLUMN]: 35.19 }, rowNumber: 24 },
      { month: "2025-02", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 1.01, [TJSP_SELIC_CUMULATIVE_COLUMN]: 36.20 }, rowNumber: 25 },
      { month: "2025-03", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.99, [TJSP_SELIC_CUMULATIVE_COLUMN]: 37.19 }, rowNumber: 26 },
      { month: "2025-04", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.96, [TJSP_SELIC_CUMULATIVE_COLUMN]: 38.15 }, rowNumber: 27 },
      { month: "2025-05", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 1.06, [TJSP_SELIC_CUMULATIVE_COLUMN]: 39.21 }, rowNumber: 28 },
      { month: "2025-06", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 1.14, [TJSP_SELIC_CUMULATIVE_COLUMN]: 40.35 }, rowNumber: 29 },
      { month: "2025-07", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 1.10, [TJSP_SELIC_CUMULATIVE_COLUMN]: 41.45 }, rowNumber: 30 },
      { month: "2025-08", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 1.28, [TJSP_SELIC_CUMULATIVE_COLUMN]: 42.73 }, rowNumber: 31 },
    ];
    const base = makeInput();
    const input: CalculationInput = {
      ...base,
      startDate: "2023-03-01",
      endDate: "2025-08-31",
      dataset: { ...base.dataset, records },
      profile: { ...base.profile, segments: [{ ...base.profile.segments[0], fromMonth: "2023-03", toMonth: "2025-08" }] },
    };
    const result = calculateWithTjspSelicMethod(input);
    expect(result.correctedPrincipal).toBeCloseTo(1281.9, 8);
    expect(result.correctedPrincipal - 1000).toBeCloseTo(281.9, 8);
    expect(result.rows[0].correctionRate).toBe(0);
  });

  it("bloqueia segmentos distintos que reutilizam o mesmo identificador", () => {
    const input = makeInput({ endDate: "2022-02-28" });
    input.profile.segments = [
      { ...input.profile.segments[0], toMonth: "2022-01" },
      { ...input.profile.segments[0], fromMonth: "2022-02", toMonth: "2022-02", correctionColumn: TJSP_SELIC_MONTHLY_COLUMN, correctionFormat: "monthly-percent", interestFormat: "none" },
    ];
    expect(() => calculateWithTjspSelicMethod(input)).toThrow(/mesmo identificador/i);
  });

  it("encadeia correção IPCA-E anterior e SELIC acumulada sem fallback nem capitalização", () => {
    const base = makeInput();
    const input: CalculationInput = {
      ...base,
      startDate: "2021-12-01",
      endDate: "2022-02-28",
      dataset: {
        ...base.dataset,
        columns: [...base.dataset.columns, "IPCA-E mensal"],
        records: [
          { month: "2021-12", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0, [TJSP_SELIC_CUMULATIVE_COLUMN]: 0, "IPCA-E mensal": 0.5 }, rowNumber: 1 },
          { month: "2022-01", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.77, [TJSP_SELIC_CUMULATIVE_COLUMN]: 0.77, "IPCA-E mensal": 0 }, rowNumber: 2 },
          { month: "2022-02", values: { [TJSP_SELIC_MONTHLY_COLUMN]: 0.73, [TJSP_SELIC_CUMULATIVE_COLUMN]: 1.5, "IPCA-E mensal": 0 }, rowNumber: 3 },
        ],
      },
      profile: {
        ...base.profile,
        segments: [
          { ...base.profile.segments[0], id: "pre-ec113", label: "IPCA-E", fromMonth: "2021-12", toMonth: "2021-12", correctionColumn: "IPCA-E mensal", correctionFormat: "monthly-percent", interestFormat: "none" },
          { ...base.profile.segments[0], id: "ec113-original", label: "SELIC única", fromMonth: "2022-01", toMonth: "2022-02" },
        ],
      },
    };
    const result = calculateWithTjspSelicMethod(input);
    expect(result.rows).toHaveLength(3);
    expect(result.rows[0].correctionAmount).toBeCloseTo(5, 8);
    expect(result.rows[1].correctionAmount).toBeCloseTo(7.7385, 8);
    expect(result.rows[2].correctionAmount).toBeCloseTo(7.3365, 8);
    expect(result.total).toBeCloseTo(1020.075, 8);
  });

  it("não usa percentual mensal como fallback quando falta o acumulado oficial", () => {
    const input = makeInput({ dataset: { ...makeInput().dataset, columns: ["Competência", TJSP_SELIC_MONTHLY_COLUMN] } });
    expect(() => calculateWithTjspSelicMethod(input)).toThrow(/Não há fallback/i);
  });

  it("bloqueia o cálculo quando falta o acumulado da competência inicial", () => {
    const input = makeInput({
      startDate: "2022-02-01",
      endDate: "2022-02-28",
      dataset: {
        ...makeInput().dataset,
        records: [makeInput().dataset.records[0], {
          ...makeInput().dataset.records[1],
          values: { ...makeInput().dataset.records[1].values, [TJSP_SELIC_CUMULATIVE_COLUMN]: null },
        }],
      },
    });
    expect(() => calculateWithTjspSelicMethod(input)).toThrow(/competência inicial/i);
  });

  it("bloqueia se a variação mensal não corresponder à diferença dos acumulados", () => {
    const input = makeInput();
    input.dataset.records[1].values[TJSP_SELIC_MONTHLY_COLUMN] = 0.74;
    expect(() => calculateWithTjspSelicMethod(input)).toThrow(/não corresponde à diferença/i);
  });
});
