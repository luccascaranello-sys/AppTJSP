import type { DailySeriesMap } from "./dailySeries";
import type { SeriesPurpose } from "./seriesIdentification";

const normalized = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();
const cells = (line: string) => line.trim().startsWith("|") && line.trim().endsWith("|") ? line.trim().slice(1, -1).split("|").map((item) => item.trim()) : [];

function dateValue(raw: string): string | null {
  const text = raw.trim();
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  const date = br ? `${br[3]}-${br[2]}-${br[1]}` : text;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null;
}

/** Aceita tabelas diárias com cabeçalhos que identifiquem índice e fator ou percentual diário. */
export function parseDailyMarkdown(text: string): DailySeriesMap {
  if (text.length > 1_000_000) throw new Error("A tabela diária excede um milhão de caracteres.");
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  for (let index = 0; index < lines.length - 1; index++) {
    const header = cells(lines[index]);
    const separator = cells(lines[index + 1]);
    if (!header.length || separator.length !== header.length || !separator.every((cell) => /^:?-{3,}:?$/.test(cell))) continue;
    const dateIndex = header.findIndex((value) => /^(data|dia)$/.test(normalized(value)));
    if (dateIndex < 0) continue;
    const mapped = header.map((name): { purpose: SeriesPurpose; percent: boolean } | null => {
      const value = normalized(name);
      const purpose: SeriesPurpose | null = /\bipca 15\b|\bipca15\b/.test(value) ? "ipca-15" : /\bipca e\b|\bipcae\b/.test(value) ? "ipca-e" : /\bipca\b/.test(value) ? "ipca" : /\bselic\b/.test(value) ? "selic" : /\bpoupanca\b/.test(value) ? "poupanca" : null;
      if (!purpose) return null;
      if (!/\bdiari[oa]\b/.test(value)) throw new Error(`A coluna “${name}” não identifica frequência diária.`);
      const factor = /\bfator\b/.test(value);
      const percent = /%|\bpercentual\b/.test(value);
      if (factor === percent) throw new Error(`Não foi possível identificar se “${name}” contém fator diário ou percentual diário.`);
      return { purpose, percent };
    });
    const active = mapped.filter((item): item is NonNullable<typeof item> => item !== null);
    if (!active.length) throw new Error("Não foram identificadas colunas de séries diárias.");
    if (new Set(active.map((item) => item.purpose)).size !== active.length) throw new Error("Há colunas diárias duplicadas para a mesma série.");
    const result: DailySeriesMap = {};
    for (const item of active) result[item.purpose] = {};
    let count = 0;
    for (let row = index + 2; row < lines.length; row++) {
      const values = cells(lines[row]);
      if (!values.length) break;
      if (values.length !== header.length) throw new Error(`Número de colunas inválido na linha ${row + 1}.`);
      const date = dateValue(values[dateIndex]);
      if (!date) throw new Error(`Data diária inválida na linha ${row + 1}.`);
      for (let col = 0; col < mapped.length; col++) {
        const item = mapped[col];
        if (!item || !values[col] || values[col] === "-") continue;
        const raw = values[col].replace(/%/g, "").trim();
        if (!/^-?\d+(?:[,.]\d+)?$/.test(raw)) throw new Error(`Valor diário inválido na linha ${row + 1}.`);
        const n = Number(raw.replace(",", "."));
        const factor = item.percent ? 1 + n / 100 : n;
        if (!Number.isFinite(factor) || factor <= 0) throw new Error(`Fator diário inválido na linha ${row + 1}.`);
        const series = result[item.purpose]!;
        if (Object.hasOwn(series, date)) throw new Error(`Data ${date} duplicada na série ${item.purpose}.`);
        series[date] = factor;
        count++;
      }
    }
    if (!count) throw new Error("A tabela não contém valores diários válidos.");
    return result;
  }
  throw new Error("Não foi encontrada tabela diária com coluna Data.");
}
