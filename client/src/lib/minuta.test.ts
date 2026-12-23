import { describe, expect, it } from "vitest";
import { LEGAL_RATE_COLUMN, createNatureCriteria, legalRuleSpec, periodDisplayName } from "./legalCriteria";
import { buildJudicialMinute } from "./minuta";
import type { CalculationResult, CalculationRow, LegalPeriodId, NatureCriteria } from "./types";

function criteriaFor(
  periodId: LegalPeriodId,
  fromMonth: string,
  toMonth: string,
  overrides: Partial<NatureCriteria> = {},
): NatureCriteria {
  const base = createNatureCriteria("geral", `${fromMonth}-01`, `${toMonth}-28`);
  const empty = { fromMonth: "", toMonth: "", correctionColumn: "", correctionFormat: "", interestColumn: "", interestFormat: "", interestMethod: "", interestBase: "", selicColumn: "", selicFormat: "" } as const;
  return {
    ...base,
    requisitionPhase: "pre-requisition",
    monthPolicy: "full-months-only",
    roundingPolicy: "full-precision",
    periods: {
      "pre-ec113": { ...empty },
      "ec113-original": { ...empty },
      "post-ec136": { ...empty },
      [periodId]: { ...empty, fromMonth, toMonth },
    },
    ...overrides,
  };
}

function row(month: string, overrides: Partial<CalculationRow> = {}): CalculationRow {
  return {
    month,
    segment: "Regra configurada",
    correctionSeries: "IPCA-E série",
    correctionIndexLabel: "IPCA-E/IBGE",
    correctionFormat: "monthly-percent",
    correctionRate: 0.01,
    correctionFactor: 1.01,
    principalBefore: 100,
    correctionAmount: 1,
    correctedPrincipal: 101,
    interestSeries: "Juros mensais",
    interestSourceDescription: "Coluna “Juros mensais” da tabela fornecida.",
    normativeBasis: "",
    interpretationCaveat: "Ressalva de teste proveniente dos metadados da regra.",
    interestFormat: "monthly-percent",
    interestMethod: "simple",
    interestBase: "original",
    interestRate: 0.005,
    interestAmount: 0.5,
    accruedInterest: 0.5,
    charges: [],
    accumulated: 101.5,
    ...overrides,
  };
}

function result(rows: CalculationRow[], overrides: Partial<CalculationResult> = {}): CalculationResult {
  return {
    originalAmount: 100,
    correctedPrincipal: 101,
    interestTotal: 0.5,
    chargesTotal: 0,
    total: 101.5,
    rows,
    policyLabel: "Inclui integralmente os meses que contêm os termos inicial e final; sem rateio diário.",
    roundingLabel: "Sem arredondamento intermediário; exibição em centavos.",
    source: { fileName: "conta.md", sheetName: "Índices", headerRow: 2, dateColumnName: "Competência" },
    coverageStart: "2020-01-15",
    coverageEnd: "2020-01-31",
    ...overrides,
  };
}

describe("buildJudicialMinute", () => {
  it("gera minuta para parcela única com termos, planilha, séries, fundamentos e ressalvas", () => {
    const criteria = criteriaFor("pre-ec113", "2020-01", "2020-01");
    const legal = legalRuleSpec(criteria, "pre-ec113");
    const calculation = result([row("2020-01", { normativeBasis: legal.normativeBasis, interpretationCaveat: legal.caveat })]);

    const text = buildJudicialMinute(calculation, criteria, "single");

    expect(text).toContain("não constitui decisão judicial nem ato oficial");
    expect(text).toContain("arquivo “conta.md”, aba “Índices”, cabeçalho na linha 2");
    expect(text).toContain("coluna “Competência”");
    expect(text).toContain("Termo inicial: 15/01/2020; termo final: 31/01/2020");
    expect(text).toContain("R$");
    expect(text).toContain("100,00");
    expect(text).toContain("IPCA-E série");
    expect(text).toContain("Variação mensal (%)");
    expect(text).toContain("Juros mensais");
    expect(text).toContain("juros simples sobre valor original");
    expect(text).toContain(legal.normativeBasis);
    expect(text).toContain(legal.caveat);
    expect(text).toContain(periodDisplayName("pre-ec113"));
    expect(text).not.toContain("cada parcela foi atualizada separadamente");
  });

  it("declara a premissa consolidada no modo por parcela, inclusive com uma competência", () => {
    const criteria = criteriaFor("pre-ec113", "2024-01", "2024-02");
    const calculation = result([row("2024-01"), row("2024-02")], {
      originalAmount: 250,
      total: 300,
      coverageStart: "2024-01-05",
      coverageEnd: "2024-02-29",
      installments: [{ label: "Parcela informada", originalAmount: 250, startDate: "2024-01-05", correctedPrincipal: 285, interestTotal: 15, chargesTotal: 0, total: 300 }],
    });

    const text = buildJudicialMinute(calculation, criteria, "installments");

    expect(text).toContain("Período consolidado: 01/2024 a 02/2024; 1 competências incluídas.");
    expect(text).toContain("o valor informado por parcela foi aplicado a cada competência do período");
    expect(text).not.toContain("Parcela informada: termo inicial");
  });

  it("identifica a SELIC como índice único sem declarar juros separados", () => {
    const criteria = criteriaFor("ec113-original", "2023-04", "2023-04");
    const legal = legalRuleSpec(criteria, "ec113-original");
    const calculation = result([row("2023-04", {
      correctionSeries: "SELIC acumulada",
      correctionIndexLabel: legal.indexLabel,
      correctionFormat: "monthly-factor",
      interestSeries: "Sem juros declarado",
      interestSourceDescription: "A SELIC atua uma única vez como índice que engloba correção e juros.",
      interestFormat: "none",
      normativeBasis: legal.normativeBasis,
      interpretationCaveat: legal.caveat,
    })]);

    const text = buildJudicialMinute(calculation, criteria, "single");

    expect(text).toContain("SELIC — índice único");
    expect(text).toContain("SELIC acumulada");
    expect(text).toContain("Não foram aplicados juros separados");
    expect(text).toContain(legal.normativeBasis);
    expect(text).toContain(legal.caveat);
  });

  it("explicita a fonte derivada da taxa legal, o método/base e o fundamento registrado", () => {
    const criteria = criteriaFor("post-ec136", "2026-01", "2026-01", {
      periods: {
        "pre-ec113": { fromMonth: "", toMonth: "", correctionColumn: "", correctionFormat: "", interestColumn: "", interestFormat: "", interestMethod: "", interestBase: "", selicColumn: "", selicFormat: "" },
        "ec113-original": { fromMonth: "", toMonth: "", correctionColumn: "", correctionFormat: "", interestColumn: "", interestFormat: "", interestMethod: "", interestBase: "", selicColumn: "", selicFormat: "" },
        "post-ec136": { fromMonth: "2026-01", toMonth: "2026-01", correctionColumn: "IPCA — variação mensal (%)", correctionFormat: "monthly-percent", interestColumn: LEGAL_RATE_COLUMN, interestFormat: "monthly-percent", interestMethod: "simple", interestBase: "corrected", selicColumn: "SELIC tabela", selicFormat: "monthly-percent" },
      },
    });
    const legal = legalRuleSpec(criteria, "post-ec136");
    const calculation = result([row("2026-01", {
      correctionSeries: "IPCA — variação mensal (%)",
      correctionIndexLabel: legal.indexLabel,
      interestSeries: LEGAL_RATE_COLUMN,
      interestSourceDescription: "SELIC da coluna “SELIC tabela” menos IPCA mensal da coluna de correção “IPCA — variação mensal (%)”; a correção monetária usa esse mesmo IPCA mensal.",
      interestMethod: "simple",
      interestBase: "corrected",
      normativeBasis: legal.normativeBasis,
      interpretationCaveat: legal.caveat,
    })], { coverageStart: "2026-01-01", coverageEnd: "2026-01-31" });

    const text = buildJudicialMinute(calculation, criteria, "single");

    expect(text).toContain("SELIC da coluna “SELIC tabela” menos IPCA mensal da coluna de correção “IPCA — variação mensal (%)”");
    expect(text).toContain("Série SELIC selecionada para derivação: coluna “SELIC tabela”");
    expect(text).toContain("juros simples sobre principal corrigido");
    expect(text).toContain(legal.normativeBasis);
    expect(text).toContain(legal.caveat);
  });

  it("mostra as faixas temporais fixas e a competência de transição", () => {
    const criteria = criteriaFor("pre-ec113", "2021-12", "2021-12", {
    });
    const legal = legalRuleSpec(criteria, "pre-ec113");
    const calculation = result([row("2021-12", { normativeBasis: legal.normativeBasis, interpretationCaveat: legal.caveat })], {
      coverageStart: "2021-12-01",
      coverageEnd: "2021-12-31",
    });

    const text = buildJudicialMinute(calculation, criteria, "single");

    expect(text).toContain("Intervalos mensais: faixas fixas aplicadas automaticamente; não há ajuste manual.");
    expect(text).toContain("12/2021");
    expect(text).toContain("2021-12: competência mensal atribuída automaticamente");
    expect(text).toContain("A competência 12/2021 foi atribuída automaticamente ao regime anterior à EC 113/2021");
  });
});
