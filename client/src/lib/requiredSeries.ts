import { rulesOnDate, type ExactNature } from "./exactDateRules";
import type { SeriesPurpose } from "./seriesIdentification";

/** Relaciona as séries necessárias ao intervalo inclusivo, incluindo transições. */
export function requiredSeries(nature: ExactNature, start: string, end: string): SeriesPurpose[] {
  rulesOnDate(nature, start);
  rulesOnDate(nature, end);
  if (start > end) throw new Error("O fim deve ser igual ou posterior ao início.");
  const boundaries = [start, "2001-08-01", "2003-01-11", "2009-07-01", "2022-01-01", "2025-09-10"].filter((date) => date >= start && date <= end);
  const result = new Set<SeriesPurpose>();
  for (const date of boundaries) {
    const rule = rulesOnDate(nature, date);
    result.add(rule.correction);
    if (rule.interest === "poupanca") result.add("poupanca");
    if (rule.interest === "taxa-legal") { result.add("selic"); result.add("ipca-15"); }
  }
  return [...result];
}
