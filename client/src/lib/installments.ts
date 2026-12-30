import { calculateExactInstallment, type ExactInstallment, type ExactResult } from "./exactCalculation";
import type { ExactNature } from "./exactDateRules";
import { createMonthlyLookup, type SelectedSeriesMap } from "./monthlySeries";
import type { ParsedDataset } from "./types";
import type { ExpropriationCase } from "./expropriation";
import type { DailySeriesMap } from "./dailySeries";
import { parseDateInput } from "./calculator";
import type { SelicTargetTable } from "./selicTarget";

/** Distribui o valor sem arredondamento intermediário. */
export function allocateToDates(total: number, dates: string[]): ExactInstallment[] {
  if (!Number.isFinite(total) || total <= 0 || dates.length < 1) throw new Error("Informe valor positivo e pelo menos uma data de vencimento.");
  const share = total / dates.length;
  return dates.map((dueDate, index) => ({ dueDate, amount: index === dates.length - 1 ? total - share * (dates.length - 1) : share }));
}

/** Verifica o período declarado e devolve o vencimento mais antigo. */
export function earliestDueDate(start: string, end: string, dates: string[]): string {
  const first = parseDateInput(start);
  const last = parseDateInput(end);
  if (!first || !last || first > last) throw new Error("Informe um período geral válido.");
  if (!dates.length) throw new Error("Informe ao menos um vencimento.");
  for (const value of dates) {
    const due = parseDateInput(value);
    if (!due || due < first || due > last) throw new Error("Cada vencimento deve estar dentro do período informado.");
  }
  return dates.reduce((earliest, value) => value < earliest ? value : earliest);
}

export function calculateInstallments(input: { nature: ExactNature; installments: ExactInstallment[]; endDate: string; dataset: ParsedDataset; series: SelectedSeriesMap; dailySeries?: DailySeriesMap; expropriation?: ExpropriationCase; selicTarget?: SelicTargetTable }): { original: number; principal: number; interest: number; total: number; installments: ExactResult[] } {
  if (!input.installments.length) throw new Error("Informe ao menos uma parcela.");
  const sum = input.installments.reduce((total, item) => total + item.amount, 0);
  if (!Number.isFinite(sum) || sum <= 0 || input.installments.some((item) => !Number.isFinite(item.amount) || item.amount <= 0)) throw new Error("Informe valor positivo para cada parcela.");
  const monthlyLookup = createMonthlyLookup(input.dataset);
  const installments = input.installments.map((installment) => calculateExactInstallment({ ...input, installment, monthlyLookup, compensationShare: installment.amount / sum }));
  const original = installments.reduce((sum, value) => sum + value.original, 0);
  const principal = installments.reduce((sum, value) => sum + value.principal, 0);
  const interest = installments.reduce((sum, value) => sum + value.interest, 0);
  const total = principal + interest;
  if (![original, principal, interest, total].every((value) => Number.isFinite(value) && Math.abs(value) <= 10_000_000_000)) throw new Error("O total ultrapassa o limite técnico de R$ 10 bilhões.");
  return { original, principal, interest, total, installments };
}
