import { describe, expect, it } from "vitest";
import { calculate } from "./calculator";
import {
  buildNatureProfile,
  createNatureCriteria,
  deriveLegalRateDataset,
  LEGAL_RATE_COLUMN,
  legalRuleSpec,
  periodDisplayName,
  validateNatureCriteria,
} from "./legalCriteria";
import { buildJudicialMinute } from "./minuta";
import type { CreditNature, NatureCriteria, ParsedDataset } from "./types";

function criteriaFor(nature: CreditNature, start: string, end: string, overrides: Partial<NatureCriteria> = {}): NatureCriteria {
  return {
    ...createNatureCriteria(nature, start, end),
    requisitionPhase: "pre-requisition",
    monthPolicy: "full-months-only",
    roundingPolicy: "full-precision",
    ...overrides,
  };
}

const dataset: ParsedDataset = {
  fileName: "tabela-tjsp.md", sheetName: "Índices", headerRow: 1, dateColumn: 0,
  columns: ["Competência", "IPCA-E — variação mensal (%)", "IPCA — variação mensal (%)", "SELIC mensal", "Juros pré-EC"],
  records: [
    { month: "2021-12", values: { "IPCA-E — variação mensal (%)": 0.6, "IPCA — variação mensal (%)": 0.3, "SELIC mensal": 0.7, "Juros pré-EC": 0.2 }, rowNumber: 2 },
    { month: "2025-09", values: { "IPCA-E — variação mensal (%)": 0.5, "IPCA — variação mensal (%)": 0.2, "SELIC mensal": 0.6, "Juros pré-EC": 0.1 }, rowNumber: 3 },
    { month: "2025-10", values: { "IPCA-E — variação mensal (%)": 0.4, "IPCA — variação mensal (%)": 0.25, "SELIC mensal": 0.5, "Juros pré-EC": 0.1 }, rowNumber: 4 },
  ],
  warnings: [],
};

describe("critérios jurídicos e transições mensais", () => {
  it("adota IPCA-E como correção antes da EC 113 e exige juros separados por natureza", () => {
    for (const nature of ["tributaria", "previdenciaria", "desapropriacao", "geral"] as const) {
      const criteria = criteriaFor(nature, "2021-12-01", "2021-12-31");
      const spec = legalRuleSpec(criteria, "pre-ec113");
      expect(spec.available).toBe(true);
      expect(spec.indexLabel).toContain("IPCA-E/IBGE");
      expect(spec.interestKind).toBe("series");
      
    }
  });

  it("preserva SELIC como índice único durante a vigência original da EC 113", () => {
    for (const nature of ["tributaria", "previdenciaria", "desapropriacao", "geral"] as const) {
      const spec = legalRuleSpec(criteriaFor(nature, "2023-01-01", "2023-01-31"), "ec113-original");
      expect(spec.available).toBe(true);
      expect(spec.indexLabel).toContain("SELIC — índice único");
      expect(spec.interestKind).toBe("none");
    }
  });

  it("usa IPCA mensal como correção pós-EC 136 e calcula juros SELIC menos IPCA para todas as naturezas", () => {
    const criteria = criteriaFor("geral", "2025-10-01", "2025-10-31");
    const post = criteria.periods["post-ec136"];
    Object.assign(post, {
      correctionColumn: "IPCA — variação mensal (%)", correctionFormat: "monthly-percent",
      selicColumn: "SELIC mensal", selicFormat: "monthly-percent",
      interestMethod: "simple", interestBase: "corrected",
    });
    const spec = legalRuleSpec(criteria, "post-ec136");
    expect(spec.indexLabel).toContain("IPCA/IBGE");
    expect(spec.interestKind).toBe("legal");
    const derived = deriveLegalRateDataset(dataset, criteria);
    expect(derived.records.find((record) => record.month === "2025-10")?.values[LEGAL_RATE_COLUMN]).toBeCloseTo(0.25);
    expect(buildNatureProfile(criteria).segments[0]).toMatchObject({ interestMethod: "simple", interestBase: "corrected" });
    expect(validateNatureCriteria(criteria, "2025-10-01", "2025-10-31")).toEqual([]);
    post.interestMethod = "";
    expect(validateNatureCriteria(criteria, "2025-10-01", "2025-10-31").some((issue) => issue.includes("incidência e a base dos juros"))).toBe(true);
    post.interestMethod = "simple";
    for (const nature of ["tributaria", "previdenciaria", "desapropriacao", "geral"] as const) {
      const each = criteriaFor(nature, "2025-10-01", "2025-10-31");
      Object.assign(each.periods["post-ec136"], {
        correctionColumn: "IPCA — variação mensal (%)", correctionFormat: "monthly-percent",
          selicColumn: "SELIC mensal", selicFormat: "monthly-percent",
        interestMethod: "simple", interestBase: "corrected",
      });
      expect(legalRuleSpec(each, "post-ec136").indexLabel).toContain("IPCA/IBGE");
      expect(legalRuleSpec(each, "post-ec136").interestKind).toBe("legal");
      expect(validateNatureCriteria(each, "2025-10-01", "2025-10-31")).toEqual([]);
    }
  });

  it("mantém a competência de publicação no regime anterior: 12/2021 e 09/2025", () => {
    const december = criteriaFor("geral", "2021-12-01", "2021-12-31");
    expect(december.periods["pre-ec113"]).toMatchObject({ fromMonth: "2021-12", toMonth: "2021-12" });
    expect(december.periods["ec113-original"]).toMatchObject({ fromMonth: "", toMonth: "" });

    const september = criteriaFor("geral", "2025-09-01", "2025-09-30");
    expect(september.periods["ec113-original"]).toMatchObject({ fromMonth: "2025-09", toMonth: "2025-09" });
    expect(september.periods["post-ec136"]).toMatchObject({ fromMonth: "", toMonth: "" });

    const acrossBoth = criteriaFor("geral", "2021-10-01", "2025-11-30");
    expect(acrossBoth.periods["pre-ec113"].toMonth).toBe("2021-12");
    expect(acrossBoth.periods["ec113-original"].fromMonth).toBe("2022-01");
    expect(acrossBoth.periods["ec113-original"].toMonth).toBe("2025-09");
    expect(acrossBoth.periods["post-ec136"].fromMonth).toBe("2025-10");
    expect(validateNatureCriteria(acrossBoth, "2021-10-01", "2025-11-30").some((issue) => issue.startsWith("Lacuna de regra"))).toBe(false);
  });

  it("bloqueia qualquer alteração manual das faixas temporais fixas", () => {
    const criteria = criteriaFor("geral", "2021-12-01", "2022-01-31");
    criteria.periods["pre-ec113"].toMonth = "2022-01";
    const issues = validateNatureCriteria(criteria, "2021-12-01", "2022-01-31");
    expect(issues.some((issue) => issue.includes("faixa temporal é fixa"))).toBe(true);
  });

  it("exige séries IPCA-E e juros sem aceitar fallback silencioso", () => {
    const criteria = criteriaFor("geral", "2021-12-01", "2021-12-31");
    const mapping = criteria.periods["pre-ec113"];
    mapping.correctionColumn = "IPCA — variação mensal (%)";
    mapping.correctionFormat = "monthly-percent";
    mapping.interestFormat = "monthly-percent";
    mapping.interestColumn = "Juros pré-EC";
    mapping.interestMethod = "simple";
    mapping.interestBase = "original";
    expect(validateNatureCriteria(criteria, "2021-12-01", "2021-12-31").some((issue) => issue.includes("IPCA-E"))).toBe(true);
    mapping.correctionColumn = "IPCA-E — variação mensal (%)";
    expect(validateNatureCriteria(criteria, "2021-12-01", "2021-12-31")).toEqual([]);
    mapping.interestFormat = "none";
    expect(validateNatureCriteria(criteria, "2021-12-01", "2021-12-31").some((issue) => issue.includes("série de juros de mora"))).toBe(true);
  });

  it("registra o cálculo consolidado sem listar uma linha de minuta para cada competência", () => {
    const criteria = criteriaFor("geral", "2021-12-01", "2021-12-31");
    Object.assign(criteria.periods["pre-ec113"], {
      correctionColumn: "IPCA-E — variação mensal (%)", correctionFormat: "monthly-percent",
      interestFormat: "monthly-percent", interestColumn: "Juros pré-EC", interestMethod: "simple", interestBase: "original",
    });
    const result = calculate({
      originalAmount: 100,
      startDate: "2021-12-01",
      endDate: "2021-12-31",
      nature: "geral",
      profile: buildNatureProfile(criteria),
      dataset,
    });
    const minute = buildJudicialMinute({ ...result, installments: [{ label: "Competência 12/2021", originalAmount: 100, startDate: "2021-12-01", correctedPrincipal: result.correctedPrincipal, interestTotal: result.interestTotal, chargesTotal: 0, total: result.total }] }, criteria, "installments");
    expect(minute).toContain("Período consolidado");
    expect(minute).not.toContain("Parcela 01");
    expect(minute).toContain("12/2021");
  });

  it("blocks the post-requisition phase and reports invalid range gaps", () => {
    const criteria = criteriaFor("geral", "2021-12-01", "2021-12-31", { requisitionPhase: "requisition-issued" });
    expect(validateNatureCriteria(criteria, "2021-12-01", "2021-12-31")).toContain("Requisitório já expedido: esta ferramenta não calcula a fase posterior à expedição. Nenhum resultado ou minuta foi gerado.");
    expect(periodDisplayName("pre-ec113")).toContain("EC 113");
  });
});
