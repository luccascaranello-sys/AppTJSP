import type { ParsedDataset } from "./types";
import { createMonthlyLookup, monthlyFactor } from "./monthlySeries";

export type SeriesPurpose = "ipca-e" | "ipca" | "ipca-15" | "selic" | "poupanca";
export type SeriesRepresentation = "monthly-percent" | "monthly-factor" | "index-level" | "cumulative-percent";
export interface SeriesIdentification { column: string | null; representation: SeriesRepresentation | null; candidates: string[] }

const normalized = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();
/** Bloqueia rótulos conhecidos incompatíveis, mas permite séries não identificadas. */
export function compatibleSeriesColumn(column: string, purpose: SeriesPurpose): boolean {
  const key = normalized(column);
  if (/\bmeta\b/.test(key) && /\bselic\b/.test(key)) return false;
  const named: SeriesPurpose | null = /\bipca 15\b|\bipca15\b/.test(key) ? "ipca-15" : /\bipca e\b|\bipcae\b/.test(key) ? "ipca-e" : /\bipca\b/.test(key) ? "ipca" : /\bselic\b/.test(key) ? "selic" : /\bpoupanca\b/.test(key) ? "poupanca" : null;
  return named === null || named === purpose;
}
export function representationOf(column: string): SeriesRepresentation | null {
  const key = normalized(column);
  return /\b(fator acumulado|indice|numero indice)\b/.test(key) ? "index-level"
    : /acumulad/.test(key) && /%|percentual/.test(key) ? "cumulative-percent"
    : /\bfator mensal\b/.test(key) ? "monthly-factor"
    : /variacao mensal|taxa mensal|%/.test(key) && !/acumulad/.test(key) ? "monthly-percent" : null;
}

/** Apenas escolhe automaticamente quando existe uma opção identificável e inequívoca. */
export function identifySeries(dataset: ParsedDataset, purpose: SeriesPurpose, months: string[] = []): SeriesIdentification {
  const candidates = dataset.columns.filter((name, index) => {
    if (index === dataset.dateColumn) return false;
    const key = normalized(name);
    if (/composicao historica/.test(key)) return false;
    if (purpose === "ipca-e") return /\bipca e\b|\bipcae\b/.test(key);
    if (purpose === "ipca-15") return /\bipca 15\b|\bipca15\b/.test(key);
    if (purpose === "ipca") return /\bipca\b/.test(key) && !/\bipca (e|15)\b|\bipcae\b|\bipca15\b/.test(key);
    if (purpose === "selic") return /\bselic\b/.test(key) && !/\bmeta\b/.test(key);
    return /\bpoupanca\b/.test(key);
  });
  const lookup = months.length && candidates.length ? createMonthlyLookup(dataset) : undefined;
  let column = candidates.length === 1 ? candidates[0] : null;
  // Reconhecer uma coluna e verificar sua cobertura são operações distintas:
  // uma lacuna não transforma um cabeçalho inequívoco em escolha manual.
  const monthly = candidates.filter((name) => {
    const representation = representationOf(name);
    return representation === "monthly-percent" || representation === "monthly-factor";
  });
  if (!column && monthly.length === 1) column = monthly[0];
  if (!column && months.length && candidates.length > 1) {
    const usable = candidates.flatMap((name) => {
      const representation = representationOf(name);
      if (!representation) return [];
      try { return [{ name, representation, factors: months.map((month) => monthlyFactor(dataset, { column: name, representation }, month, purpose, lookup)) }]; }
      catch { return []; }
    });
    if (usable.length === 1) column = usable[0].name;
    else if (usable.filter((item) => item.representation === "monthly-percent" || item.representation === "monthly-factor").length === 1) column = usable.find((item) => item.representation === "monthly-percent" || item.representation === "monthly-factor")!.name;
    else if (usable.length > 1 && usable.every((item) => item.factors.every((factor, index) => Math.abs(factor - usable[0].factors[index]) < 1e-8))) {
      column = usable.find((item) => item.representation === "monthly-percent" || item.representation === "monthly-factor")?.name ?? usable[0].name;
    }
  }
  if (!column) return { column: null, representation: null, candidates };
  return { column, representation: representationOf(column), candidates };
}
