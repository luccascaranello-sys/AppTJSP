export interface ExpropriationCase {
  kind: "common" | "agrarian";
  taking: "direct" | "indirect";
  possessionDate: string;
  titleDate: string;
  endDate: string;
  offer: number;
  award: number;
  lostProfitsProven: boolean;
  socialFunctionExclusion: boolean;
  annualRatePercent: number;
}

export interface CompensationLine { year: number; from: string; to: string; days: number; daysInYear: number; interest: number }

export function expropriationDate(input: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
  if (!match) throw new Error("Informe todas as datas da desapropriação.");
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 100 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new Error(`Data inválida: ${input}.`);
  return date;
}

/** Base conforme ADI 2.332: diferença entre o valor fixado e 80% da oferta, em uma mesma data-base. */
export function validateExpropriation(input: ExpropriationCase): { base: number; start: Date; end: Date; applicable: boolean; rate: number } {
  if (input.kind !== "common" && input.kind !== "agrarian") throw new Error("Selecione a modalidade da desapropriação.");
  if (input.taking !== "direct" && input.taking !== "indirect") throw new Error("Informe se a desapropriação é direta ou indireta.");
  const possession = expropriationDate(input.possessionDate);
  const title = input.taking === "indirect" ? expropriationDate(input.titleDate) : possession;
  const end = expropriationDate(input.endDate);
  if (!Number.isFinite(input.offer) || input.offer < 0 || !Number.isFinite(input.award) || input.award <= 0) throw new Error("Informe a oferta e um valor fixado válidos.");
  if (!Number.isFinite(input.annualRatePercent) || input.annualRatePercent < 0 || (input.kind === "common" && input.annualRatePercent > 6) || (input.kind === "agrarian" && input.annualRatePercent > 100)) throw new Error("Informe uma taxa compensatória válida; na desapropriação comum o limite é 6% ao ano.");
  if (typeof input.lostProfitsProven !== "boolean" || typeof input.socialFunctionExclusion !== "boolean") throw new Error("Informe as condições de incidência dos juros compensatórios.");
  const start = possession > title ? possession : title;
  const base = Math.max(input.award - 0.8 * input.offer, 0);
  return { base, start, end, applicable: input.lostProfitsProven && !input.socialFunctionExclusion, rate: input.annualRatePercent / 100 };
}

/** Antecipação necessária para incluir juros compensatórios sem iniciar o principal antes do vencimento. */
export function compensationCoverageStart(dueDate: string, input?: ExpropriationCase): string {
  if (!input) return dueDate;
  const compensation = validateExpropriation(input);
  const start = compensation.start.toISOString().slice(0, 10);
  return compensation.applicable && compensation.rate > 0 && compensation.base > 0 && start < dueDate && start <= input.endDate && start < "2022-01-01" ? start : dueDate;
}

export function compensatoryInterest(input: ExpropriationCase): { base: number; total: number; lines: CompensationLine[] } {
  const { base, start, end, applicable, rate } = validateExpropriation(input);
  if (!applicable || end < start) return { base, total: 0, lines: [] };
  const lines: CompensationLine[] = [];
  let cursor = start;
  const dayMs = 86_400_000;
  while (cursor <= end) {
    const year = cursor.getUTCFullYear();
    const afterYear = new Date(Date.UTC(year + 1, 0, 1));
    const afterEnd = new Date(end.getTime() + dayMs);
    const after = afterEnd < afterYear ? afterEnd : afterYear;
    const days = (after.getTime() - cursor.getTime()) / dayMs;
    const daysInYear = (afterYear.getTime() - Date.UTC(year, 0, 1)) / dayMs;
    lines.push({ year, from: cursor.toISOString().slice(0, 10), to: new Date(after.getTime() - dayMs).toISOString().slice(0, 10), days, daysInYear, interest: base * rate * days / daysInYear });
    cursor = after;
  }
  return { base, total: lines.reduce((sum, line) => sum + line.interest, 0), lines };
}
