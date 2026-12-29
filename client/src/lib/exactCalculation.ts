import { legalRate, prorateMonthlyFactor, prorateSimpleMonthlyRate } from "./dailyMath";
import { rulesOnDate, type ExactNature, type ExactRule } from "./exactDateRules";
import { createMonthlyLookup, monthlyFactor, priorMonth, type MonthlyLookup, type SelectedSeriesMap } from "./monthlySeries";
import type { ParsedDataset } from "./types";
import { validateExpropriation, type ExpropriationCase } from "./expropriation";
import { dailyIntervalFactor, type DailySeriesMap } from "./dailySeries";

export interface ExactInstallment { dueDate: string; amount: number }
export interface ExactLine { from: string; to: string; rule: ExactRule; factor: number; interestRate: number; interestBase: number; correction: number; interest: number; principal: number }
export interface ExactResult { original: number; principal: number; interest: number; total: number; lines: ExactLine[] }

function validDate(input: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) throw new Error("Informe datas exatas válidas.");
  const [y, m, d] = input.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (y < 100 || date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) throw new Error(`Data inválida: ${input}.`);
  return date;
}
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const nextDay = (date: Date) => new Date(date.getTime() + 86_400_000);
const previousDay = (date: Date) => new Date(date.getTime() - 86_400_000);
const sameRule = (a: ExactRule, b: ExactRule) => a.correction === b.correction && a.interest === b.interest;

/** Cálculo de uma parcela. Limites de período são inclusivos. */
export function calculateExactInstallment(input: { nature: ExactNature; installment: ExactInstallment; endDate: string; dataset: ParsedDataset; series: SelectedSeriesMap; monthlyLookup?: MonthlyLookup; dailySeries?: DailySeriesMap; expropriation?: ExpropriationCase; compensationShare?: number }): ExactResult {
  const { nature, installment, dataset, series } = input;
  const lookup = input.monthlyLookup ?? createMonthlyLookup(dataset);
  const end = validDate(input.endDate);
  let cursor = validDate(installment.dueDate);
  if (end < cursor) throw new Error("O vencimento precisa ser anterior ou igual ao termo final.");
  if (!Number.isFinite(installment.amount) || installment.amount <= 0 || installment.amount > 10_000_000_000) throw new Error("Informe valor positivo dentro do limite técnico de R$ 10 bilhões.");
  if (nature === "desapropriacao" && !input.expropriation) throw new Error("Informe os dados da desapropriação para calcular os juros compensatórios.");
  const compensation = nature === "desapropriacao" && input.expropriation ? validateExpropriation(input.expropriation) : null;
  if (compensation && dateKey(compensation.end) !== input.endDate) throw new Error("O termo final da desapropriação diverge do termo final do cálculo.");
  if (compensation?.applicable && compensation.rate > 0 && compensation.start < cursor && compensation.start <= end && compensation.start < new Date("2022-01-01T00:00:00.000Z")) {
    throw new Error("O início dos juros compensatórios antecede o vencimento da parcela. Esta configuração ainda não é suportada e não será calculada parcialmente.");
  }
  const share = input.compensationShare ?? 1;
  if (!Number.isFinite(share) || share <= 0 || share > 1) throw new Error("Rateio inválido da base compensatória.");
  let compensationBase = compensation ? compensation.base * share : 0;
  let principal = installment.amount;
  let interest = 0;
  const lines: ExactLine[] = [];
  while (cursor <= end) {
    const from = dateKey(cursor);
    const rule = rulesOnDate(nature, from);
    const month = from.slice(0, 7);
    const daysInMonth = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate();
    let after = nextDay(cursor);
    while (after <= end && dateKey(after).slice(0, 7) === month && sameRule(rule, rulesOnDate(nature, dateKey(after))) && !(compensation && cursor < compensation.start && after >= compensation.start)) after = nextDay(after);
    const days = (after.getTime() - cursor.getTime()) / 86_400_000;
    const through = dateKey(previousDay(after));
    const dailyFactor = dailyIntervalFactor(input.dailySeries ?? {}, rule.correction, from, through);
    const factor = dailyFactor ?? prorateMonthlyFactor(monthlyFactor(dataset, series[rule.correction], month, rule.correction, lookup), days, daysInMonth);
    const before = principal;
    principal *= factor;
    compensationBase *= factor;
    const correction = principal - before;
    let monthlyRate = 0;
    if (rule.interest === "0.5-percent-month") monthlyRate = 0.005;
    else if (rule.interest === "1-percent-month") monthlyRate = 0.01;
    else if (rule.interest === "poupanca") {
      if (!series.poupanca && !input.dailySeries?.poupanca) throw new Error(`A tabela fonte TJSP da poupança é necessária para ${month}.`);
      if (!input.dailySeries?.poupanca) monthlyRate = monthlyFactor(dataset, series.poupanca, month, "poupança", lookup) - 1;
    } else if (rule.interest === "taxa-legal") {
      const previous = priorMonth(month);
      const [previousYear, previousMonth] = previous.split("-").map(Number);
      const priorLast = new Date(Date.UTC(previousYear, previousMonth, 0)).getUTCDate();
      const selic = dailyIntervalFactor(input.dailySeries ?? {}, "selic", `${month}-01`, `${month}-${String(daysInMonth).padStart(2, "0")}`) ?? monthlyFactor(dataset, series.selic, month, "SELIC", lookup);
      const ipca15 = dailyIntervalFactor(input.dailySeries ?? {}, "ipca-15", `${previous}-01`, `${previous}-${String(priorLast).padStart(2, "0")}`) ?? monthlyFactor(dataset, series["ipca-15"], previous, "IPCA-15 anterior", lookup);
      monthlyRate = legalRate(selic, ipca15);
    }
    const annualDays = (Date.UTC(cursor.getUTCFullYear() + 1, 0, 1) - Date.UTC(cursor.getUTCFullYear(), 0, 1)) / 86_400_000;
    const dailySavings = rule.interest === "poupanca" ? dailyIntervalFactor(input.dailySeries ?? {}, "poupanca", from, through, "simple") : null;
    const interestRate = rule.interest === "compensatorios" && compensation && compensation.applicable && cursor >= compensation.start
      ? compensation.rate * days / annualDays
      : dailySavings === null ? prorateSimpleMonthlyRate(monthlyRate, days, daysInMonth) : dailySavings - 1;
    const interestBase = rule.interest === "none" ? 0 : rule.interest === "compensatorios" ? compensationBase : principal;
    const lineInterest = interestBase * interestRate;
    interest += lineInterest;
    if (![principal, interest, principal + interest].every((value) => Number.isFinite(value) && Math.abs(value) <= 10_000_000_000)) throw new Error("Resultado excede o limite técnico de precisão.");
    lines.push({ from, to: dateKey(previousDay(after)), rule, factor, interestRate, interestBase, correction, interest: lineInterest, principal });
    cursor = after;
  }
  return { original: installment.amount, principal, interest, total: principal + interest, lines };
}
