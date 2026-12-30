import { safeCsvLabel } from "./exportSafety";
import type { ExactNature } from "./exactDateRules";
import type { ExactResult } from "./exactCalculation";
import type { SelectedSeriesMap } from "./monthlySeries";
import { validateExpropriation, type ExpropriationCase } from "./expropriation";

export interface ExactMemoryInput { nature: ExactNature; source: string; endDate: string; series: SelectedSeriesMap; dailyPurposes?: string[]; warnings?: string[]; expropriation?: ExpropriationCase; installments: ExactResult[] }
const cell = (value: string | number) => `"${(typeof value === "number" ? value.toString().replace(".", ",") : safeCsvLabel(value)).replace(/"/g, '""')}"`;

/** Memorial auditável; células são protegidas contra fórmulas em planilhas. */
export function exactMemoryCsv(input: ExactMemoryInput): string {
  const rows: Array<Array<string | number>> = [
    ["Memória de cálculo — fase anterior à expedição"], ["Natureza", input.nature], ["Fonte", input.source], ["Termo final", input.endDate],
    ["Séries"], ...Object.entries(input.series).map(([purpose, selection]) => [purpose, selection?.column ?? "", selection?.representation ?? ""]), ...((input.dailyPurposes ?? []).map((purpose) => [purpose, "série diária", "fator diário"])),
    ...(input.warnings ?? []).map((warning) => ["Aviso", warning]),
    [], ["Parcela", "Início", "Fim", "Correção", "Juros", "Fator", "Taxa proporcional", "Base dos juros (média diária nos compensatórios)", "Valor correção", "Valor juros", "Principal", "Início período meta", "Meta anual (%)", "Taxa mensal", "Fator SELIC", "Fator IPCA anterior"],
  ];
  if (input.expropriation) {
    const details = input.expropriation;
    const calculated = validateExpropriation(details);
    rows.splice(4, 0, ["Desapropriação", details.kind, details.taking], ["Imissão ou ocupação", details.possessionDate], ["Aquisição titulada", details.titleDate], ["Início compensatórios", calculated.start.toISOString().slice(0, 10)], ["Oferta na data-base", details.offer], ["Valor fixado na data-base", details.award], ["Base compensatória inicial: valor fixado menos 80% da oferta", calculated.base], ["Taxa anual compensatória (%)", details.annualRatePercent], ["Juros compensatórios cabíveis", calculated.applicable ? "sim" : "não"]);
  }
  input.installments.forEach((installment, index) => installment.lines.forEach((line) => rows.push([index + 1, line.from, line.to, line.rule.correction, line.rule.interest, line.factor, line.interestRate, line.interestBase, line.correction, line.interest, line.principal, line.targetPeriod ?? "", line.targetPercent ?? "", line.monthlyInterestRate ?? "", line.selicFactor ?? "", line.priorIpcaFactor ?? ""])));
  rows.push([], ["Parcela", "Vencimento", "Valor original", "Principal corrigido", "Juros", "Total"]);
  input.installments.forEach((installment, index) => rows.push([index + 1, installment.dueDate, installment.original, installment.principal, installment.interest, installment.total]));
  return "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
}
