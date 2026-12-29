import { safeCsvLabel } from "./exportSafety";
import type { ExactNature } from "./exactDateRules";
import type { ExactResult } from "./exactCalculation";
import type { SelectedSeriesMap } from "./monthlySeries";

export interface ExactMemoryInput { nature: ExactNature; source: string; endDate: string; series: SelectedSeriesMap; dailyPurposes?: string[]; installments: ExactResult[] }
const cell = (value: string | number) => `"${(typeof value === "number" ? value.toString().replace(".", ",") : safeCsvLabel(value)).replace(/"/g, '""')}"`;

/** Memorial auditável; células são protegidas contra fórmulas em planilhas. */
export function exactMemoryCsv(input: ExactMemoryInput): string {
  const rows: Array<Array<string | number>> = [
    ["Memória de cálculo — fase anterior à expedição"], ["Natureza", input.nature], ["Fonte", input.source], ["Termo final", input.endDate],
    ["Séries"], ...Object.entries(input.series).map(([purpose, selection]) => [purpose, selection?.column ?? "", selection?.representation ?? ""]), ...((input.dailyPurposes ?? []).map((purpose) => [purpose, "série diária", "fator diário"])),
    [], ["Parcela", "Início", "Fim", "Correção", "Juros", "Fator", "Taxa proporcional", "Base dos juros", "Valor correção", "Valor juros", "Principal"],
  ];
  input.installments.forEach((installment, index) => installment.lines.forEach((line) => rows.push([index + 1, line.from, line.to, line.rule.correction, line.rule.interest, line.factor, line.interestRate, line.interestBase, line.correction, line.interest, line.principal])));
  rows.push([], ["Parcela", "Valor original", "Principal corrigido", "Juros", "Total"]);
  input.installments.forEach((installment, index) => rows.push([index + 1, installment.original, installment.principal, installment.interest, installment.total]));
  return "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
}
