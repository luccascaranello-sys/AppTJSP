import type { ExactResult } from "./exactCalculation";
import type { ExactNature } from "./exactDateRules";
import type { InterestRule } from "./exactDateRules";
import type { SelectedSeriesMap } from "./monthlySeries";
import { validateExpropriation, type ExpropriationCase } from "./expropriation";

const labels: Record<ExactNature, string> = { geral: "administrativa geral", servidores: "servidores e empregados públicos", previdenciaria: "previdenciária", tributaria: "tributária", desapropriacao: "desapropriação" };
const money = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
const date = (value: string) => value.split("-").reverse().join("/");
const interestLabels: Record<InterestRule, string> = { "0.5-percent-month": "0,5% ao mês", "1-percent-month": "1% ao mês", poupanca: "remuneração da poupança", "taxa-legal": "Taxa Legal", compensatorios: "compensatórios", none: "sem juros separados" };

/** Rascunho descritivo com base exclusivamente nos resultados calculados. */
export function buildExactMinute(input: { nature: ExactNature; start: string; end: string; source: string; series?: SelectedSeriesMap; dailyPurposes?: string[]; warnings?: string[]; expropriation?: ExpropriationCase; installments: ExactResult[] }): string {
  const original = input.installments.reduce((sum, item) => sum + item.original, 0);
  const principal = input.installments.reduce((sum, item) => sum + item.principal, 0);
  const interest = input.installments.reduce((sum, item) => sum + item.interest, 0);
  const periods = input.installments.flatMap((item, index) => item.lines.map((line) => `Parcela ${index + 1}, de ${date(line.from)} a ${date(line.to)}: correção ${line.rule.correction.toUpperCase()}; juros ${interestLabels[line.rule.interest]}; fator ${line.factor.toPrecision(10)}; taxa proporcional ${(line.interestRate * 100).toPrecision(8)}%; ${line.rule.interest === "compensatorios" ? "base média diária dos juros" : "base dos juros"} ${money(line.interestBase)}; correção ${money(line.correction)} e juros ${money(line.interest)}.${line.targetPeriod ? ` Meta vigente em ${date(line.targetPeriod)}: ${line.targetPercent}% ao ano; juros mensais ${(line.monthlyInterestRate! * 100).toPrecision(8)}%.` : ""}${line.selicFactor !== undefined ? ` Taxa Legal personalizada: fator SELIC ${line.selicFactor}, fator IPCA anterior ${line.priorIpcaFactor}; piso zero.` : ""}`));
  return [
    "MEMÓRIA DE CÁLCULO — RASCUNHO PARA CONFERÊNCIA",
    `Natureza informada: ${labels[input.nature]}. Período informado: ${date(input.start)} a ${date(input.end)}. Fase anterior à expedição declarada pelo usuário.`,
    `Fonte das séries: ${input.source}.`,
    ...(input.warnings ?? []).map((warning) => `Aviso de importação: ${warning}`),
    `Séries utilizadas: ${[...Object.entries(input.series ?? {}).map(([purpose, selection]) => `${purpose}: ${selection?.column} (${selection?.representation})`), ...(input.dailyPurposes ?? []).map((purpose) => `${purpose}: série diária`)].join("; ") || "nenhuma informada"}.`,
    ...(input.expropriation ? [(() => { const value = input.expropriation!; const info = validateExpropriation(value); return `Desapropriação ${value.kind === "common" ? "comum" : "para reforma agrária"}, ${value.taking === "direct" ? "direta" : "indireta"}. Imissão ou ocupação em ${date(value.possessionDate)}${value.taking === "indirect" ? `; aquisição titulada em ${date(value.titleDate)}` : ""}. Valores na data-base: oferta ${money(value.offer)}, valor fixado ${money(value.award)}; base inicial compensatória ${money(info.base)} (diferença positiva entre o valor fixado e 80% da oferta). Taxa anual ${value.annualRatePercent}%; incidência ${info.applicable ? "declarada cabível" : "afastada pelos dados informados"}.`; })()] : []),
    `Valor original: ${money(original)}. Principal corrigido: ${money(principal)}. Juros: ${money(interest)}. Total atualizado: ${money(principal + interest)}.`,
    ...input.installments.map((item, index) => `Parcela ${index + 1}: vencimento em ${date(item.dueDate)}; valor original ${money(item.original)}.`),
    "Datas inicial e final de cada trecho incluídas. Fatores mensais foram proporcionalizados em escala composta e taxas simples pelos dias reais do mês quando não havia série diária.",
    ...periods,
    "Os valores e critérios devem ser conferidos com o título, a tabela de índices e profissional habilitado antes de uso.",
  ].join("\n\n");
}
