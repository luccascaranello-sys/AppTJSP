import { legalRate, prorateMonthlyFactor, prorateSimpleMonthlyRate } from "./dailyMath";
import { rulesOnDate, type ExactNature, type ExactRule } from "./exactDateRules";
import { createMonthlyLookup, monthlyFactor, priorMonth, type MonthlyLookup, type SelectedSeriesMap } from "./monthlySeries";
import type { ParsedDataset } from "./types";
import { compensationCoverageStart, validateExpropriation, type ExpropriationCase } from "./expropriation";
import { dailyIntervalFactor, type DailySeriesMap } from "./dailySeries";
import { ensureTargetCoverage, savingsPeriodStart, savingsRate, targetAt, type SelicTargetTable } from "./selicTarget";

export interface ExactInstallment { dueDate: string; amount: number }
export interface ExactLine { from: string; to: string; rule: ExactRule; factor: number; interestRate: number; interestBase: number; correction: number; interest: number; principal: number; targetPeriod?: string; targetPercent?: number; monthlyInterestRate?: number; selicFactor?: number; priorIpcaFactor?: number }
export interface ExactResult { dueDate: string; original: number; principal: number; interest: number; total: number; lines: ExactLine[] }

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
export function calculateExactInstallment(input: { nature: ExactNature; installment: ExactInstallment; endDate: string; dataset: ParsedDataset; series: SelectedSeriesMap; monthlyLookup?: MonthlyLookup; dailySeries?: DailySeriesMap; expropriation?: ExpropriationCase; compensationShare?: number; selicTarget?: SelicTargetTable }): ExactResult {
  const { nature, installment, dataset, series } = input;
  const lookup = input.monthlyLookup ?? createMonthlyLookup(dataset);
  const end = validDate(input.endDate);
  const due = validDate(installment.dueDate);
  if (end < due) throw new Error("O vencimento precisa ser anterior ou igual ao termo final.");
  if (!Number.isFinite(installment.amount) || installment.amount <= 0 || installment.amount > 10_000_000_000) throw new Error("Informe valor positivo dentro do limite técnico de R$ 10 bilhões.");
  if (nature === "desapropriacao" && !input.expropriation) throw new Error("Informe os dados da desapropriação para calcular os juros compensatórios.");
  const compensation = nature === "desapropriacao" && input.expropriation ? validateExpropriation(input.expropriation) : null;
  if (compensation && dateKey(compensation.end) !== input.endDate) throw new Error("O termo final da desapropriação diverge do termo final do cálculo.");
  let cursor = validDate(compensationCoverageStart(installment.dueDate, nature === "desapropriacao" ? input.expropriation : undefined));
  const share = input.compensationShare ?? 1;
  if (!Number.isFinite(share) || share <= 0 || share > 1) throw new Error("Rateio inválido da base compensatória.");
  let compensationBase = compensation ? compensation.base * share : 0;
  let principal = 0;
  let interest = 0;
  const lines: ExactLine[] = [];
  while (cursor <= end) {
    if (cursor.getTime() === due.getTime()) principal = installment.amount;
    const from = dateKey(cursor);
    const rule = rulesOnDate(nature, from);
    const month = from.slice(0, 7);
    const daysInMonth = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate();
    let after = nextDay(cursor);
    while (after <= end && dateKey(after).slice(0, 7) === month && sameRule(rule, rulesOnDate(nature, dateKey(after))) && !(compensation && cursor < compensation.start && after >= compensation.start) && !(cursor < due && after >= due) && !(rule.interest === "poupanca" && (dateKey(after) === "2012-05-04" || savingsPeriodStart(installment.dueDate, dateKey(after)) !== savingsPeriodStart(installment.dueDate, from)))) after = nextDay(after);
    const days = (after.getTime() - cursor.getTime()) / 86_400_000;
    const through = dateKey(previousDay(after));
    const dailyFactor = dailyIntervalFactor(input.dailySeries ?? {}, rule.correction, from, through);
    const factor = dailyFactor ?? prorateMonthlyFactor(monthlyFactor(dataset, series[rule.correction], month, rule.correction, lookup), days, daysInMonth);
    const before = principal;
    principal *= factor;
    const compensationBaseBefore = compensationBase;
    if (compensation && cursor >= compensation.start) compensationBase *= factor;
    const correction = principal - before;
    let monthlyRate = 0;
    let targetPeriod: string | undefined;
    let targetPercent: number | undefined;
    let selicFactor: number | undefined;
    let priorIpcaFactor: number | undefined;
    if (rule.interest === "0.5-percent-month") monthlyRate = 0.005;
    else if (rule.interest === "1-percent-month") monthlyRate = 0.01;
    else if (rule.interest === "poupanca") {
      if (from < "2012-05-04") monthlyRate = 0.005;
      else {
        targetPeriod = savingsPeriodStart(installment.dueDate, from);
        ensureTargetCoverage(input.selicTarget, targetPeriod, through);
        targetPercent = targetAt(input.selicTarget, targetPeriod);
        monthlyRate = savingsRate(targetPercent);
      }
    } else if (rule.interest === "taxa-legal") {
      const previous = priorMonth(month);
      const [previousYear, previousMonth] = previous.split("-").map(Number);
      const priorLast = new Date(Date.UTC(previousYear, previousMonth, 0)).getUTCDate();
      const selic = dailyIntervalFactor(input.dailySeries ?? {}, "selic", `${month}-01`, `${month}-${String(daysInMonth).padStart(2, "0")}`) ?? monthlyFactor(dataset, series.selic, month, "SELIC", lookup);
      const ipca = dailyIntervalFactor(input.dailySeries ?? {}, "ipca", `${previous}-01`, `${previous}-${String(priorLast).padStart(2, "0")}`) ?? monthlyFactor(dataset, series.ipca, previous, "IPCA anterior", lookup);
      selicFactor = selic; priorIpcaFactor = ipca;
      monthlyRate = legalRate(selic, ipca);
    }
    const annualDays = (Date.UTC(cursor.getUTCFullYear() + 1, 0, 1) - Date.UTC(cursor.getUTCFullYear(), 0, 1)) / 86_400_000;
    const interestRate = rule.interest === "compensatorios" && compensation && compensation.applicable && cursor >= compensation.start
      ? compensation.rate * days / annualDays
      : prorateSimpleMonthlyRate(monthlyRate, days, daysInMonth);
    let compensationInterestBase = compensationBase;
    if (rule.interest === "compensatorios" && compensation && compensation.applicable && cursor >= compensation.start) {
      let dailyBase = compensationBaseBefore;
      let sum = 0;
      const dailyValues = input.dailySeries?.[rule.correction];
      const evenFactor = Math.pow(factor, 1 / days);
      for (let day = 0; day < days; day++) {
        const key = dateKey(new Date(cursor.getTime() + day * 86_400_000));
        dailyBase *= dailyValues ? dailyValues[key] : evenFactor;
        sum += dailyBase;
      }
      compensationInterestBase = sum / days;
    }
    const interestBase = rule.interest === "none" ? 0 : rule.interest === "compensatorios" ? compensationInterestBase : principal;
    const lineInterest = interestBase * interestRate;
    interest += lineInterest;
    if (![principal, interest, principal + interest].every((value) => Number.isFinite(value) && Math.abs(value) <= 10_000_000_000)) throw new Error("Resultado excede o limite técnico de precisão.");
    lines.push({ from, to: dateKey(previousDay(after)), rule, factor, interestRate, interestBase, correction, interest: lineInterest, principal, targetPeriod, targetPercent, monthlyInterestRate: monthlyRate, selicFactor, priorIpcaFactor });
    cursor = after;
  }
  return { dueDate: installment.dueDate, original: installment.amount, principal, interest, total: principal + interest, lines };
}
