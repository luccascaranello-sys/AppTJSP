import { calculate, monthsCoveredByPolicy } from "./calculator";
import type { CalculationInput, CalculationResult, PeriodRule } from "./types";
import { TJSP_SELIC_CUMULATIVE_COLUMN, TJSP_SELIC_MONTHLY_COLUMN } from "./tjspMarkdown";

const MAX_SAFE_JUDICIAL_AMOUNT = 10_000_000_000;
const RATE_TOLERANCE = 1e-8;

function previousMonth(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return monthNumber === 1
    ? `${String(year - 1).padStart(4, "0")}-12`
    : `${String(year).padStart(4, "0")}-${String(monthNumber - 1).padStart(2, "0")}`;
}

function containsMonth(segment: PeriodRule, month: string): boolean {
  return (!segment.fromMonth || month >= segment.fromMonth) && (!segment.toMonth || month <= segment.toMonth);
}

function safeAmount(value: number, month: string, label: string): number {
  if (!Number.isFinite(value) || Math.abs(value) > MAX_SAFE_JUDICIAL_AMOUNT) {
    throw new Error(`O resultado de ${label} em ${month} excedeu o limite numérico seguro. O cálculo foi interrompido.`);
  }
  return value;
}

/**
 * Uses the TJSP cumulative-difference method for SELIC segments while preserving
 * the ordinary monthly calculation in the preceding and following regimes.
 * No alternate SELIC series or monthly-compounding fallback is used.
 */
export function calculateWithTjspSelicMethod(input: CalculationInput): CalculationResult {
  const { dataset, profile } = input;
  if (new Set(profile.segments.map((segment) => segment.id)).size !== profile.segments.length) {
    throw new Error("Há segmentos distintos que reutilizam o mesmo identificador.");
  }
  const configuredSelic = profile.segments.some((segment) => /SELIC/i.test(segment.correctionColumn));
  const hasTjspCumulativeSelic = dataset.columns.includes(TJSP_SELIC_CUMULATIVE_COLUMN)
    && dataset.columns.includes(TJSP_SELIC_MONTHLY_COLUMN);

  if (!hasTjspCumulativeSelic) {
    if (configuredSelic) throw new Error("A série SELIC do TJSP exige a tabela oficial com variação mensal e acumulado. Não há fallback para percentual mensal ou outra série.");
    return calculate(input);
  }
  if (!configuredSelic) return calculate(input);

  const selicSegments = profile.segments.filter((segment) => /SELIC/i.test(segment.correctionColumn));
  for (const segment of selicSegments) {
    if (segment.correctionColumn !== TJSP_SELIC_MONTHLY_COLUMN || segment.correctionFormat !== "monthly-percent"
      || segment.interestFormat !== "none" || segment.additionalCharges.length > 0) {
      throw new Error("Para a SELIC acumulada do TJSP, selecione a coluna oficial de variação mensal como percentual e não some juros ou encargos separados no mesmo regime.");
    }
  }

  const months = monthsCoveredByPolicy(input.startDate, input.endDate, profile.monthPolicy);
  const firstSelicIndex = months.findIndex((month) => {
    const segment = profile.segments.find((candidate) => containsMonth(candidate, month));
    return segment?.correctionColumn === TJSP_SELIC_MONTHLY_COLUMN;
  });
  if (firstSelicIndex < 0) return calculate(input);

  // A zeroed SELIC monthly series lets the ordinary engine validate all dates,
  // monthly coverage, non-SELIC corrections, and configured interest sources.
  const templateDataset = {
    ...dataset,
    records: dataset.records.map((record) => ({
      ...record,
      values: { ...record.values, [TJSP_SELIC_MONTHLY_COLUMN]: 0 },
    })),
  };
  const template = calculate({ ...input, dataset: templateDataset });
  if (!template.rows.length) return template;

  const rowsByMonth = new Map(dataset.records.map((record) => [record.month, record.values]));
  const firstSelicMonth = months[firstSelicIndex];
  const precedingRegimeExists = firstSelicIndex > 0;
  const firstSelicCumulative = rowsByMonth.get(firstSelicMonth)?.[TJSP_SELIC_CUMULATIVE_COLUMN];
  if (firstSelicCumulative === null || firstSelicCumulative === undefined || !Number.isFinite(firstSelicCumulative)) {
    throw new Error(`O acumulado SELIC da competência inicial ${firstSelicMonth} não está disponível. O cálculo foi interrompido.`);
  }
  // If the calculation begins inside the SELIC regime, the first included
  // competence is the baseline. If the account reaches SELIC from an earlier
  // regime, the SELIC segment includes its first competence.
  const startsInsideSelic = !precedingRegimeExists && firstSelicMonth !== "2022-01";

  let principal = input.originalAmount;
  let accruedInterest = 0;
  let selicBasePrincipal: number | null = null;

  const rows = template.rows.map((templateRow, index) => {
    const segment = profile.segments.find((candidate) => containsMonth(candidate, templateRow.month));
    if (!segment) throw new Error(`Nenhuma regra foi encontrada para ${templateRow.month}.`);
    if (segment.additionalCharges.length) throw new Error("A combinação da SELIC acumulada com encargos adicionais não está implementada; o cálculo foi bloqueado sem aproximação.");

    const principalBefore = principal;
    let correctionRate = templateRow.correctionRate;
    let correctionAmount = 0;

    if (segment.correctionColumn === TJSP_SELIC_MONTHLY_COLUMN) {
      if (selicBasePrincipal === null) selicBasePrincipal = principal;
      const values = rowsByMonth.get(templateRow.month);
      const currentCumulative = values?.[TJSP_SELIC_CUMULATIVE_COLUMN];
      const previousCumulative = templateRow.month === "2022-01"
        ? 0
        : rowsByMonth.get(previousMonth(templateRow.month))?.[TJSP_SELIC_CUMULATIVE_COLUMN];
      const monthlyValue = values?.[TJSP_SELIC_MONTHLY_COLUMN];
      if (currentCumulative === null || currentCumulative === undefined || !Number.isFinite(currentCumulative)
        || previousCumulative === null || previousCumulative === undefined || !Number.isFinite(previousCumulative)
        || monthlyValue === null || monthlyValue === undefined || !Number.isFinite(monthlyValue)) {
        throw new Error(`Acumulado ou variação mensal SELIC ausente em ${templateRow.month}. O cálculo foi interrompido.`);
      }
      const monthlyDifference = currentCumulative - previousCumulative;
      if (monthlyDifference < 0 || Math.abs(monthlyDifference - monthlyValue) > RATE_TOLERANCE) {
        throw new Error(`A variação mensal SELIC em ${templateRow.month} não corresponde à diferença entre acumulados consecutivos. Confira o PDF oficial.`);
      }
      const isBaselineMonth = index === firstSelicIndex && startsInsideSelic;
      const appliedDifference = isBaselineMonth ? 0 : monthlyDifference;
      correctionRate = appliedDifference / 100;
      correctionAmount = safeAmount((selicBasePrincipal * appliedDifference) / 100, templateRow.month, "correção SELIC");
      principal = safeAmount(principal + correctionAmount, templateRow.month, "correção SELIC");
    } else {
      const factor = 1 + correctionRate;
      if (!Number.isFinite(factor) || factor <= 0) throw new Error(`Fator de correção inválido em ${templateRow.month}.`);
      principal = safeAmount(principal * factor, templateRow.month, "correção monetária");
      correctionAmount = principal - principalBefore;
    }

    let interestRate = 0;
    let interestAmount = 0;
    if (segment.interestFormat !== "none") {
      interestRate = templateRow.interestRate;
      const basePrincipal = segment.interestBase === "corrected" ? principal : input.originalAmount;
      const base = basePrincipal + (segment.interestMethod === "compound" ? accruedInterest : 0);
      interestAmount = safeAmount(base * interestRate, templateRow.month, "juros");
      accruedInterest = safeAmount(accruedInterest + interestAmount, templateRow.month, "juros acumulados");
    }

    const accumulated = safeAmount(principal + accruedInterest, templateRow.month, "valor acumulado");
    return {
      ...templateRow,
      correctionRate,
      correctionFactor: principalBefore === 0 ? 1 : principal / principalBefore,
      principalBefore,
      correctionAmount,
      correctedPrincipal: principal,
      interestRate,
      interestAmount,
      accruedInterest,
      charges: [],
      accumulated,
    };
  });

  const total = safeAmount(principal + accruedInterest, rows.at(-1)?.month ?? firstSelicMonth, "valor total");
  return {
    ...template,
    correctedPrincipal: principal,
    interestTotal: accruedInterest,
    chargesTotal: 0,
    total,
    rows,
  };
}
