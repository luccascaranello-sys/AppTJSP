import type { SeriesPurpose } from "./seriesIdentification";

/** Cada entrada representa o fator de um dia civil. Série fornecida deve cobrir todos os dias solicitados. */
export type DailySeriesMap = Partial<Record<SeriesPurpose, Record<string, number>>>;

export function dailyIntervalFactor(series: DailySeriesMap, purpose: SeriesPurpose, from: string, to: string, mode: "compound" | "simple" = "compound"): number | null {
  const values = series[purpose];
  if (!values) return null;
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start.toISOString().slice(0, 10) !== from || end.toISOString().slice(0, 10) !== to || start > end) throw new Error("Intervalo diário inválido.");
  let factor = 1;
  for (let instant = start.getTime(); instant <= end.getTime(); instant += 86_400_000) {
    const date = new Date(instant).toISOString().slice(0, 10);
    const daily = values[date];
    if (!Number.isFinite(daily) || daily <= 0) throw new Error(`Falta fator diário válido de ${purpose} em ${date}; a série diária não será preenchida por aproximação.`);
    factor = mode === "compound" ? factor * daily : factor + daily - 1;
    if (!Number.isFinite(factor) || factor <= 0) throw new Error(`O fator acumulado de ${purpose} é inválido em ${date}.`);
  }
  return factor;
}
