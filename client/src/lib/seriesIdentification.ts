import type { ParsedDataset } from "./types";

export type SeriesPurpose = "ipca-e" | "ipca" | "ipca-15" | "selic" | "poupanca";
export type SeriesRepresentation = "monthly-percent" | "monthly-factor" | "index-level" | "cumulative-percent";
export interface SeriesIdentification { column: string | null; representation: SeriesRepresentation | null; candidates: string[] }

const normalized = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();

/** Apenas escolhe automaticamente quando existe uma opção identificável e inequívoca. */
export function identifySeries(dataset: ParsedDataset, purpose: SeriesPurpose): SeriesIdentification {
  const candidates = dataset.columns.filter((name, index) => {
    if (index === dataset.dateColumn) return false;
    const key = normalized(name);
    if (purpose === "ipca-e") return /\bipca e\b|\bipcae\b/.test(key);
    if (purpose === "ipca-15") return /\bipca 15\b|\bipca15\b/.test(key);
    if (purpose === "ipca") return /\bipca\b/.test(key) && !/\bipca (e|15)\b|\bipcae\b|\bipca15\b/.test(key);
    if (purpose === "selic") return /\bselic\b/.test(key);
    return /\bpoupanca\b/.test(key);
  });
  const column = candidates.length === 1 ? candidates[0] : null;
  if (!column) return { column: null, representation: null, candidates };
  const key = normalized(column);
  const representation: SeriesRepresentation | null = /\b(fator acumulado|indice|numero indice)\b/.test(key) ? "index-level"
    : /acumulad/.test(key) && /%|percentual/.test(key) ? "cumulative-percent"
    : /\bfator mensal\b/.test(key) ? "monthly-factor"
      : /variacao mensal|taxa mensal|%/.test(key) && !/acumulad/.test(key) ? "monthly-percent" : null;
  return { column, representation, candidates };
}
