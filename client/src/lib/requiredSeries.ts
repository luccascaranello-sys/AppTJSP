import { rulesOnDate, type ExactNature } from "./exactDateRules";
import type { SeriesPurpose } from "./seriesIdentification";
import { priorMonth } from "./monthlySeries";

export type RequiredMonths = Partial<Record<SeriesPurpose, string[]>>;

/** Identifica as competências de cada série, inclusive o IPCA-15 anterior à taxa legal. */
export function requiredMonths(nature: ExactNature, start: string, end: string): RequiredMonths {
  rulesOnDate(nature, start);
  rulesOnDate(nature, end);
  if (start > end) throw new Error("O fim deve ser igual ou posterior ao início.");
  const result: Partial<Record<SeriesPurpose, Set<string>>> = {};
  const add = (purpose: SeriesPurpose, month: string) => { (result[purpose] ??= new Set()).add(month); };
  let [year, month] = start.slice(0, 7).split("-").map(Number);
  const last = end.slice(0, 7);
  const boundaries = ["2001-08-01", "2003-01-11", "2009-07-01", "2022-01-01", "2025-09-10"];
  while (true) {
    const key = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
    const first = key === start.slice(0, 7) ? start : `${key}-01`;
    const dates = [first, ...boundaries.filter((date) => date.startsWith(key) && date > first && date <= end)];
    for (const date of dates) {
      const rule = rulesOnDate(nature, date);
      add(rule.correction, key);
      if (rule.interest === "poupanca") add("poupanca", key);
      if (rule.interest === "taxa-legal") { add("selic", key); add("ipca-15", priorMonth(key)); }
    }
    if (key === last) break;
    if (++month === 13) { month = 1; year++; }
  }
  return Object.fromEntries(Object.entries(result).map(([purpose, values]) => [purpose, [...values].sort()])) as RequiredMonths;
}

/** Relaciona as séries necessárias ao intervalo inclusivo, incluindo transições. */
export function requiredSeries(nature: ExactNature, start: string, end: string): SeriesPurpose[] {
  return Object.keys(requiredMonths(nature, start, end)) as SeriesPurpose[];
}
