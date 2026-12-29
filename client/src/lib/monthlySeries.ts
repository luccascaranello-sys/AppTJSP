import type { MonthlyRecord, ParsedDataset } from "./types";
import type { SeriesPurpose, SeriesRepresentation } from "./seriesIdentification";

export interface SelectedSeries { column: string; representation: SeriesRepresentation }
export type SelectedSeriesMap = Partial<Record<SeriesPurpose, SelectedSeries>>;
export type MonthlyLookup = ReadonlyMap<string, MonthlyRecord>;

/** Constrói um índice compartilhável e recusa competências duplicadas. */
export function createMonthlyLookup(dataset: ParsedDataset): MonthlyLookup {
  const records = new Map<string, MonthlyRecord>();
  for (const record of dataset.records) {
    if (records.has(record.month)) throw new Error(`A tabela contém a competência duplicada ${record.month}.`);
    records.set(record.month, record);
  }
  return records;
}

function previousMonth(month: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error(`Competência inválida: ${month}.`);
  const [year, m] = month.split("-").map(Number);
  return m === 1 ? `${year - 1}-12` : `${year}-${String(m - 1).padStart(2, "0")}`;
}

/** Converte o valor da competência em fator mensal, sem interpolação. */
export function monthlyFactor(dataset: ParsedDataset, selection: SelectedSeries | undefined, month: string, label: string, lookup?: MonthlyLookup): number {
  if (!selection || !dataset.columns.includes(selection.column)) throw new Error(`Identifique a série ${label} na tabela.`);
  const record = lookup ? lookup.get(month) : dataset.records.find((item) => item.month === month);
  const current = record?.values[selection.column];
  if (current == null || !Number.isFinite(current)) throw new Error(`Falta ${label} para ${month}. O cálculo foi bloqueado.`);
  let factor: number;
  if (selection.representation === "monthly-percent") factor = 1 + current / 100;
  else if (selection.representation === "monthly-factor") factor = current;
  else if (selection.representation === "index-level" || selection.representation === "cumulative-percent") {
    const prior = (lookup ? lookup.get(previousMonth(month)) : dataset.records.find((item) => item.month === previousMonth(month)))?.values[selection.column];
    if (prior == null || !Number.isFinite(prior)) throw new Error(`Falta o índice de base anterior a ${month} para ${label}.`);
    const currentBase = selection.representation === "cumulative-percent" ? 1 + current / 100 : current;
    const priorBase = selection.representation === "cumulative-percent" ? 1 + prior / 100 : prior;
    if (currentBase <= 0 || priorBase <= 0) throw new Error(`Índice acumulado inválido para ${label} em ${month}.`);
    factor = currentBase / priorBase;
  } else throw new Error(`O formato da série ${label} não foi identificado.`);
  if (!Number.isFinite(factor) || factor <= 0) throw new Error(`Fator inválido para ${label} em ${month}.`);
  return factor;
}

export function priorMonth(month: string): string { return previousMonth(month); }
