import type { ParsedDataset } from "./types";

/** Une valores complementares; nenhum valor diferente é escolhido silenciosamente. */
export function mergeIndexDatasets(datasets: ParsedDataset[]): ParsedDataset {
  if (!datasets.length) throw new Error("Selecione ao menos uma tabela mensal.");
  const columns = new Set<string>();
  const records = new Map<string, Map<string, number>>();
  for (const dataset of datasets) {
    const localColumns = dataset.columns.filter((_, index) => index !== dataset.dateColumn);
    if (new Set(localColumns).size !== localColumns.length) throw new Error(`Há colunas duplicadas em ${dataset.fileName}.`);
    localColumns.forEach((column) => columns.add(column));
    const seenMonths = new Set<string>();
    for (const row of dataset.records) {
      if (seenMonths.has(row.month)) throw new Error(`A competência ${row.month} está duplicada em ${dataset.fileName}.`);
      seenMonths.add(row.month);
      const values = records.get(row.month) ?? new Map<string, number>();
      for (const column of localColumns) {
        const value = row.values[column];
        if (value == null) continue;
        if (!Number.isFinite(value)) throw new Error(`Valor inválido para “${column}” em ${row.month}.`);
        if (values.has(column) && values.get(column) !== value) throw new Error(`Valores conflitantes para “${column}” em ${row.month}.`);
        values.set(column, value);
      }
      records.set(row.month, values);
    }
  }
  const allColumns = [...columns];
  return {
    fileName: datasets.map((dataset) => dataset.fileName).join("; "),
    sheetName: datasets.map((dataset) => dataset.sheetName).join(" + "),
    headerRow: 1,
    dateColumn: 0,
    columns: ["Competência", ...allColumns],
    records: [...records.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, values], index) => ({ month, rowNumber: index + 1, values: Object.fromEntries(allColumns.map((column) => [column, values.get(column) ?? null])) })),
    warnings: [...new Set(datasets.flatMap((dataset) => dataset.warnings))],
  };
}
