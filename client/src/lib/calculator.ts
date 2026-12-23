import type { CalculationInput, CalculationResult, CalculationRow, CreditNature, MonthPolicy, NatureProfile, PeriodRule, RoundingPolicy, SeriesFormat } from "./types";
import { monthLabel } from "./spreadsheet";
import { NATURE_OPTIONS } from "./natureRules";

export class CalculationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CalculationError";
  }
}

// Currency values retain a conservative numeric ceiling; calendar-range length is not capped.
const MAX_CENT_SAFE_AMOUNT = 10_000_000_000;
const PRECISION_LIMIT_MESSAGE = "O limite técnico para preservar resolução de centavos na aritmética do navegador é R$ 10.000.000.000,00; valores originais ou acumulados acima dele são bloqueados.";
export function parseBrazilianAmount(raw: string): number {
  let value = raw.trim().replace(/\s/g, "").replace(/^R\$/i, "");
  if (!value) return Number.NaN;
  const negativeByParentheses = value.startsWith("(") && value.endsWith(")");
  if (value.startsWith("(") !== value.endsWith(")")) return Number.NaN;
  if (negativeByParentheses) value = value.slice(1, -1);
  const sign = value.startsWith("-") ? -1 : 1;
  if (value.startsWith("-") || value.startsWith("+")) value = value.slice(1);
  if (!value || (negativeByParentheses && sign < 0)) return Number.NaN;

  if (value.includes(",")) {
    const parts = value.split(",");
    if (parts.length !== 2) return Number.NaN;
    const [integerPart, fractionPart] = parts;
    const validInteger = /^\d+$/.test(integerPart) || /^\d{1,3}(?:\.\d{3})+$/.test(integerPart);
    if (!validInteger || !/^\d+$/.test(fractionPart)) return Number.NaN;
    value = `${integerPart.replace(/\./g, "")}.${fractionPart}`;
  } else if (value.includes(".")) {
    if (/^\d{1,3}(?:\.\d{3})+$/.test(value)) value = value.replace(/\./g, "");
    else return Number.NaN;
  } else if (!/^\d+$/.test(value)) {
    return Number.NaN;
  }

  const number = Number(value);
  if (!Number.isFinite(number)) return Number.NaN;
  return negativeByParentheses || sign < 0 ? -number : number;
}

export function validateInputs(amount: string, startDate: string, endDate: string): string[] {
  const issues: string[] = [];
  const parsedAmount = parseBrazilianAmount(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) issues.push("Informe um valor inicial maior que zero no formato brasileiro (ex.: 1.234,56).");
  else if (parsedAmount > MAX_CENT_SAFE_AMOUNT) issues.push(PRECISION_LIMIT_MESSAGE);
  const start = parseDateInput(startDate);
  const end = parseDateInput(endDate);
  if (!start) issues.push("Informe um termo inicial válido.");
  if (!end) issues.push("Informe um termo final válido.");
  if (start && end && end.getTime() < start.getTime()) issues.push("O termo final deve ser igual ou posterior ao termo inicial.");
  return issues;
}

export function parseDateInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

export function allocateEqually(totalAmount: number, competenceCount: number): number[] {
  if (!Number.isFinite(totalAmount) || totalAmount <= 0 || !Number.isInteger(competenceCount) || competenceCount < 1) {
    throw new CalculationError("Informe um valor total positivo e ao menos uma competência para rateio.");
  }
  const share = totalAmount / competenceCount;
  const allocations = Array.from({ length: competenceCount }, () => share);
  const allocatedBeforeLast = allocations.slice(0, -1).reduce((sum, value) => sum + value, 0);
  allocations[competenceCount - 1] = totalAmount - allocatedBeforeLast;
  return allocations;
}

export function monthsBetween(start: string, end: string): string[] {
  const startDate = parseDateInput(start);
  const endDate = parseDateInput(end);
  if (!startDate || !endDate || endDate < startDate) throw new CalculationError("Informe datas válidas e mantenha o termo final igual ou posterior ao inicial.");
  const months: string[] = [];
  let year = startDate.getUTCFullYear();
  let month = startDate.getUTCMonth() + 1;
  const endKey = `${String(endDate.getUTCFullYear()).padStart(4, "0")}-${String(endDate.getUTCMonth() + 1).padStart(2, "0")}`;
  while (true) {
    const key = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
    months.push(key);
    if (key === endKey) break;
    month += 1;
    if (month > 12) { year += 1; month = 1; }
  }
  return months;
}

function lastDayOfMonth(year: number, month: number): number {
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month, 0);
  return date.getUTCDate();
}

export function monthsCoveredByPolicy(start: string, end: string, policy: MonthPolicy): string[] {
  if (policy !== "full-months-only") throw new CalculationError("A convenção técnica fixa aceita somente competências-calendário completas; não há rateio diário.");
  const months = monthsBetween(start, end);
  const first = parseDateInput(start);
  const last = parseDateInput(end);
  if (!first || !last) throw new CalculationError("Informe datas válidas antes de determinar competências mensais completas.");
  const firstMonth = `${String(first.getUTCFullYear()).padStart(4, "0")}-${String(first.getUTCMonth() + 1).padStart(2, "0")}`;
  const lastMonth = `${String(last.getUTCFullYear()).padStart(4, "0")}-${String(last.getUTCMonth() + 1).padStart(2, "0")}`;
  return months.filter((month) => {
    if (month === firstMonth && first.getUTCDate() !== 1) return false;
    if (month === lastMonth && last.getUTCDate() !== lastDayOfMonth(last.getUTCFullYear(), last.getUTCMonth() + 1)) return false;
    return true;
  });
}

export function countCombinedMonthlyRows(periods: Array<{ startDate: string; endDate: string }>, policy: MonthPolicy): number {
  let totalRows = 0;
  for (const period of periods) {
    totalRows += monthsCoveredByPolicy(period.startDate, period.endDate, policy).length;
  }
  return totalRows;
}

function monthBefore(month: string): string {
  const [yearValue, monthValue] = month.split("-").map(Number);
  if (monthValue === 1) return `${String(yearValue - 1).padStart(4, "0")}-12`;
  return `${String(yearValue).padStart(4, "0")}-${String(monthValue - 1).padStart(2, "0")}`;
}

function rateFor(month: string, column: string, format: SeriesFormat, rows: Map<string, Record<string, number | null>>, nature: CreditNature, label: string): number {
  if (!column) throw new CalculationError(`Selecione a coluna da série para ${label} na configuração de ${natureLabel(nature)}.`);
  if (!format) throw new CalculationError(`Selecione se “${column}” representa percentual mensal, fator mensal ou número-índice para ${label}.`);
  const row = rows.get(month);
  if (!row) throw new CalculationError(`A planilha não contém o período ${monthLabel(month)} necessário para ${label}. O cálculo foi interrompido sem preencher a lacuna.`);
  const current = row[column];
  if (current === null || current === undefined || !Number.isFinite(current)) throw new CalculationError(`A coluna “${column}” não contém um valor numérico válido em ${monthLabel(month)} (${label}).`);
  if (format === "monthly-percent") {
    const rate = current / 100;
    if (!Number.isFinite(rate) || rate <= -1) throw new CalculationError(`A taxa de ${label} em ${monthLabel(month)} seria inválida ou igual/inferior a -100%; confira o formato dos dados da planilha.`);
    return rate;
  }
  if (format === "monthly-factor") {
    const rate = current - 1;
    if (!Number.isFinite(rate) || rate <= -1) throw new CalculationError(`O fator de ${label} em ${monthLabel(month)} precisa ser maior que zero.`);
    return rate;
  }
  if (format !== "index-level") throw new CalculationError(`O formato configurado para ${label} não é reconhecido. Selecione percentual mensal, fator mensal ou número-índice.`);
  const priorMonth = monthBefore(month);
  const priorRow = rows.get(priorMonth);
  if (!priorRow) throw new CalculationError(`O número-índice de “${column}” precisa do mês-base anterior (${monthLabel(priorMonth)}), ausente na planilha. Carregue a linha-base; não será feita interpolação.`);
  const previous = priorRow[column];
  if (previous === null || previous === undefined || !Number.isFinite(previous) || previous <= 0 || current <= 0) throw new CalculationError(`Não é possível obter a variação de número-índice da série “${column}” em ${monthLabel(month)}: confira os valores deste mês e do mês anterior.`);
  const rate = current / previous - 1;
  if (!Number.isFinite(rate)) throw new CalculationError(`A variação do número-índice de “${column}” em ${monthLabel(month)} não é finita.`);
  return rate;
}

function validMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function validateProfilePeriods(profile: NatureProfile): void {
  if (!Array.isArray(profile.segments) || profile.segments.length === 0) throw new CalculationError("Cadastre ao menos uma regra de período para esta natureza.");
  const chargeIds = new Set<string>();
  for (const segment of profile.segments) {
    for (const [label, value] of [["inicial", segment.fromMonth], ["final", segment.toMonth]] as const) {
      if (value && !validMonth(value)) throw new CalculationError(`A competência ${label} da regra “${segment.label}” precisa estar no formato AAAA-MM.`);
    }
    if (segment.fromMonth && segment.toMonth && segment.fromMonth > segment.toMonth) throw new CalculationError(`A competência inicial da regra “${segment.label}” é posterior à competência final.`);
    if (!Array.isArray(segment.additionalCharges)) throw new CalculationError(`A lista de encargos adicionais da regra “${segment.label}” está inválida.`);
    for (const charge of segment.additionalCharges) {
      if (chargeIds.has(charge.id)) throw new CalculationError("Há identificadores duplicados para encargos adicionais; remova e cadastre novamente a regra duplicada.");
      chargeIds.add(charge.id);
      for (const [label, value] of [["inicial", charge.fromMonth], ["final", charge.toMonth]] as const) {
        if (value && !validMonth(value)) throw new CalculationError(`A competência ${label} do encargo “${charge.label}” precisa estar no formato AAAA-MM.`);
      }
      if (charge.fromMonth && charge.toMonth && charge.fromMonth > charge.toMonth) throw new CalculationError(`O início do encargo “${charge.label}” é posterior ao fim configurado.`);
    }
  }
}

function matchingSegment(profile: NatureProfile, month: string, nature: CreditNature): PeriodRule {
  const matches = profile.segments.filter((segment) => (!segment.fromMonth || segment.fromMonth <= month) && (!segment.toMonth || segment.toMonth >= month));
  if (matches.length > 1) throw new CalculationError(`Há mais de uma regra configurada para ${monthLabel(month)} em ${natureLabel(nature)}. Corrija a sobreposição antes de calcular.`);
  if (!matches.length) throw new CalculationError(`Não há regra configurada para ${monthLabel(month)} em ${natureLabel(nature)}. Cadastre o período faltante; nenhum critério foi presumido.`);
  return matches[0];
}

function natureLabel(nature: CreditNature): string {
  return NATURE_OPTIONS.find((option) => option.id === nature)?.label ?? nature;
}

function validateSegment(segment: PeriodRule, month: string, nature: CreditNature): void {
  if (!segment.correctionColumn || !segment.correctionFormat) throw new CalculationError(`Complete a correção monetária da regra “${segment.label}” para ${monthLabel(month)} em ${natureLabel(nature)}.`);
  if (!segment.interestFormat) throw new CalculationError(`Na regra “${segment.label}”, declare explicitamente se há juros e o formato da série, ou selecione “Sem juros” conforme o título.`);
  if (segment.interestFormat !== "none" && !segment.interestColumn) throw new CalculationError(`Selecione a série de juros para ${monthLabel(month)} na regra “${segment.label}”.`);
  if (segment.interestMethod !== "simple" && segment.interestMethod !== "compound") throw new CalculationError(`Selecione um regime de juros simples ou compostos para a regra “${segment.label}".`);
  if (segment.interestBase !== "original" && segment.interestBase !== "corrected") throw new CalculationError(`Selecione uma base de juros válida para a regra “${segment.label}".`);
}

function ensureFinite(value: number, month: string, label: string): number {
  if (!Number.isFinite(value)) throw new CalculationError(`O resultado de ${label} em ${monthLabel(month)} excedeu o intervalo numérico. Confira as séries e os formatos mapeados.`);
  if (Math.abs(value) > MAX_CENT_SAFE_AMOUNT) throw new CalculationError(`O resultado de ${label} em ${monthLabel(month)} excedeu o teto técnico de R$ 10.000.000.000,00 para preservar resolução de centavos.`);
  return value;
}

export function calculate(input: CalculationInput): CalculationResult {
  const { originalAmount, startDate, endDate, nature, profile, dataset } = input;
  if (!Number.isFinite(originalAmount) || originalAmount <= 0) throw new CalculationError("O valor original precisa ser maior que zero.");
  if (originalAmount > MAX_CENT_SAFE_AMOUNT) throw new CalculationError(PRECISION_LIMIT_MESSAGE);
  if (profile.nature !== nature) throw new CalculationError("A configuração de regras não corresponde à natureza selecionada.");
  if (profile.roundingPolicy !== "full-precision") throw new CalculationError("A convenção técnica fixa exige precisão integral entre competências e arredondamento somente na apresentação em centavos.");
  if (!profile.reviewedAdditionalCharges) throw new CalculationError("Confirme se há encargos adicionais no título (ou configure-os) antes de calcular.");
  validateProfilePeriods(profile);
  const allMonths = monthsCoveredByPolicy(startDate, endDate, profile.monthPolicy);
  if (!allMonths.length) throw new CalculationError("O intervalo não contém competência-calendário completa; os meses parciais de início/fim não são rateados. O cálculo foi bloqueado.");
  const rowsByMonth = new Map(dataset.records.map((record) => [record.month, record.values]));

  let principal = originalAmount;
  let mainInterestAccrued = 0;
  const chargeAccrued = new Map<string, number>();
  const resultRows: CalculationResult["rows"] = [];

  for (const month of allMonths) {
    const segment = matchingSegment(profile, month, nature);
    validateSegment(segment, month, nature);
    const dataRow = rowsByMonth.get(month);
    if (!dataRow) throw new CalculationError(`A planilha não cobre ${monthLabel(month)} para ${natureLabel(nature)}. Carregue uma série que cubra todo o período; nenhum índice será inventado ou extrapolado.`);

    const correctionRate = rateFor(month, segment.correctionColumn, segment.correctionFormat, rowsByMonth, nature, "correção monetária");
    const correctionFactor = 1 + correctionRate;
    if (!Number.isFinite(correctionFactor) || correctionFactor <= 0) throw new CalculationError(`O fator de correção de ${monthLabel(month)} não é positivo ou finito. Confira a série mapeada.`);
    const principalBefore = principal;
    principal = ensureFinite(principalBefore * correctionFactor, month, "correção monetária");
    const correctionAmount = principal - principalBefore;

    let interestRate = 0;
    let interestAmount = 0;
    if (segment.interestFormat !== "none") {
      interestRate = rateFor(month, segment.interestColumn, segment.interestFormat, rowsByMonth, nature, "juros");
      const basePrincipal = segment.interestBase === "corrected" ? principal : originalAmount;
      const base = ensureFinite(basePrincipal + (segment.interestMethod === "compound" ? mainInterestAccrued : 0), month, "base dos juros");
      interestAmount = ensureFinite(base * interestRate, month, "juros");
      mainInterestAccrued = ensureFinite(mainInterestAccrued + interestAmount, month, "juros acumulados");
    }

    const charges: CalculationResult["rows"][number]["charges"] = [];
    for (const charge of segment.additionalCharges) {
      if (charge.fromMonth && month < charge.fromMonth) continue;
      if (charge.toMonth && month > charge.toMonth) continue;
      if (!charge.label.trim()) throw new CalculationError(`Dê um nome ao encargo adicional configurado para ${monthLabel(month)}.`);
      if (charge.method !== "simple" && charge.method !== "compound") throw new CalculationError(`Selecione um regime simples ou composto para o encargo “${charge.label}".`);
      if (charge.base !== "original" && charge.base !== "corrected") throw new CalculationError(`Selecione uma base válida para o encargo “${charge.label}".`);
      const rate = rateFor(month, charge.column, charge.format, rowsByMonth, nature, charge.label);
      const accrued = chargeAccrued.get(charge.id) ?? 0;
      const basePrincipal = charge.base === "corrected" ? principal : originalAmount;
      const base = ensureFinite(basePrincipal + (charge.method === "compound" ? accrued : 0), month, `base de ${charge.label}`);
      let amount = ensureFinite(base * rate, month, charge.label);
      let nextAccrued = ensureFinite(accrued + amount, month, `${charge.label} acumulado`);
      chargeAccrued.set(charge.id, nextAccrued);
      charges.push({
        label: charge.label,
        series: charge.column,
        format: charge.format,
        method: charge.method,
        base: charge.base,
        rate,
        amount,
        accrued: nextAccrued,
      });
    }

    const allCharges = [...chargeAccrued.values()].reduce((sum, value) => sum + value, 0);
    const accumulated = ensureFinite(principal + mainInterestAccrued + allCharges, month, "valor acumulado");
    resultRows.push({
      month,
      segment: segment.label || "Período sem denominação",
      correctionIndexLabel: segment.correctionLabel ?? segment.correctionColumn,
      correctionSeries: segment.correctionColumn,
      correctionFormat: segment.correctionFormat,
      correctionRate,
      correctionFactor,
      principalBefore,
      correctionAmount,
      correctedPrincipal: principal,
      interestSeries: segment.interestFormat === "none" ? "Sem juros declarado" : segment.interestColumn,
      interestSourceDescription: segment.interestSourceDescription ?? segment.interestColumn,
      normativeBasis: segment.normativeBasis ?? "",
      interpretationCaveat: segment.interpretationCaveat ?? "",
      interestFormat: segment.interestFormat,
      interestMethod: segment.interestMethod,
      interestBase: segment.interestBase,
      interestRate,
      interestAmount,
      accruedInterest: mainInterestAccrued,
      charges,
      accumulated,
    });
  }

  const chargesTotal = [...chargeAccrued.values()].reduce((sum, value) => sum + value, 0);
  const total = ensureFinite(principal + mainInterestAccrued + chargesTotal, allMonths[allMonths.length - 1], "valor total");
  return {
    originalAmount,
    correctedPrincipal: principal,
    interestTotal: mainInterestAccrued,
    chargesTotal,
    total,
    rows: resultRows,
    policyLabel: monthPolicyLabel(profile.monthPolicy),
    roundingLabel: roundingPolicyLabel(profile.roundingPolicy),
    source: {
      fileName: dataset.fileName,
      sheetName: dataset.sheetName,
      headerRow: dataset.headerRow,
      dateColumnName: dataset.columns[dataset.dateColumn] ?? "Coluna de períodos",
    },
    coverageStart: startDate,
    coverageEnd: endDate,
  };
}

export function aggregateCalculationRows(target: Map<string, CalculationRow>, rows: CalculationRow[]): void {
  for (const row of rows) {
    const key = `${row.month}\u001f${row.segment}`;
    const current = target.get(key);
    if (!current) {
      target.set(key, { ...row, installmentLabel: "Competências consolidadas", charges: row.charges.map((charge) => ({ ...charge })) });
      continue;
    }
    current.principalBefore += row.principalBefore;
    current.correctionAmount += row.correctionAmount;
    current.correctedPrincipal += row.correctedPrincipal;
    current.correctionFactor = current.principalBefore === 0 ? 1 : current.correctedPrincipal / current.principalBefore;
    current.interestAmount += row.interestAmount;
    current.accruedInterest += row.accruedInterest;
    current.accumulated += row.accumulated;
    for (const charge of row.charges) {
      const existingCharge = current.charges.find((candidate) => candidate.label === charge.label && candidate.series === charge.series && candidate.format === charge.format && candidate.method === charge.method && candidate.base === charge.base);
      if (existingCharge) {
        existingCharge.amount += charge.amount;
        existingCharge.accrued += charge.accrued;
      } else current.charges.push({ ...charge });
    }
  }
}

export function combineCalculationResults(entries: Array<{ label: string; result: CalculationResult }>, aggregatedRows?: CalculationRow[]): CalculationResult {
  if (!entries.length) throw new CalculationError("Informe ao menos uma competência para consolidar o resultado.");
  const first = entries[0].result;
  const sum = (values: number[], label: string): number => {
    const total = values.reduce((accumulator, value) => accumulator + value, 0);
    if (!Number.isFinite(total) || Math.abs(total) > MAX_CENT_SAFE_AMOUNT) throw new CalculationError(`A soma dos valores excedeu o limite numérico seguro em ${label}.`);
    return total;
  };
  const rows = (aggregatedRows ?? entries.flatMap(({ label, result }) => result.rows.map((row) => ({ ...row, installmentLabel: label }))))
    .sort((left, right) => left.month.localeCompare(right.month) || (left.segment ?? "").localeCompare(right.segment ?? ""));
  const installments = entries.map(({ label, result }) => ({
    label,
    originalAmount: result.originalAmount,
    startDate: result.coverageStart,
    correctedPrincipal: result.correctedPrincipal,
    interestTotal: result.interestTotal,
    chargesTotal: result.chargesTotal,
    total: result.total,
  }));
  return {
    originalAmount: sum(entries.map(({ result }) => result.originalAmount), "o valor original"),
    correctedPrincipal: sum(entries.map(({ result }) => result.correctedPrincipal), "o principal corrigido"),
    interestTotal: sum(entries.map(({ result }) => result.interestTotal), "os juros"),
    chargesTotal: sum(entries.map(({ result }) => result.chargesTotal), "os encargos"),
    total: sum(entries.map(({ result }) => result.total), "o total atualizado"),
    rows,
    policyLabel: first.policyLabel,
    roundingLabel: first.roundingLabel,
    source: first.source,
    coverageStart: installments.map((installment) => installment.startDate).sort()[0],
    coverageEnd: entries.map(({ result }) => result.coverageEnd).sort().at(-1) ?? first.coverageEnd,
    installments,
  };
}

export function monthPolicyLabel(policy: MonthPolicy): string {
  if (policy === "full-months-only") return "Somente competências-calendário completas entre os termos; mês parcial inicial/final excluído, sem rateio diário.";
  return "Convenção mensal fixa não reconhecida.";
}

export function roundingPolicyLabel(policy: RoundingPolicy): string {
  if (policy === "full-precision") return "Sem arredondamento intermediário; arredondamento somente na apresentação monetária em centavos.";
  return "Convenção aritmética fixa não reconhecida.";
}
