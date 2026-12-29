import { calculateExactInstallment, type ExactInstallment, type ExactResult } from "./exactCalculation";
import type { ExactNature } from "./exactDateRules";
import type { SelectedSeriesMap } from "./monthlySeries";
import type { ParsedDataset } from "./types";

/** Distribui o valor sem arredondamento intermediário. */
export function allocateToDates(total: number, dates: string[]): ExactInstallment[] {
  if (!Number.isFinite(total) || total <= 0 || dates.length < 1) throw new Error("Informe valor positivo e pelo menos uma data de vencimento.");
  const share = total / dates.length;
  return dates.map((dueDate, index) => ({ dueDate, amount: index === dates.length - 1 ? total - share * (dates.length - 1) : share }));
}

export function calculateInstallments(input: { nature: ExactNature; installments: ExactInstallment[]; endDate: string; dataset: ParsedDataset; series: SelectedSeriesMap }): { original: number; principal: number; interest: number; total: number; installments: ExactResult[] } {
  if (!input.installments.length) throw new Error("Informe ao menos uma parcela.");
  const installments = input.installments.map((installment) => calculateExactInstallment({ ...input, installment }));
  const original = installments.reduce((sum, value) => sum + value.original, 0);
  const principal = installments.reduce((sum, value) => sum + value.principal, 0);
  const interest = installments.reduce((sum, value) => sum + value.interest, 0);
  const total = principal + interest;
  if (![original, principal, interest, total].every((value) => Number.isFinite(value) && Math.abs(value) <= 10_000_000_000)) throw new Error("O total ultrapassa o limite técnico de R$ 10 bilhões.");
  return { original, principal, interest, total, installments };
}
