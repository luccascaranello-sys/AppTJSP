import { useMemo } from "react";
import { compatibleSeriesColumn, identifySeries, representationOf, type SeriesPurpose, type SeriesRepresentation } from "@/lib/seriesIdentification";
import { createMonthlyLookup, monthlyFactor, type SelectedSeriesMap } from "@/lib/monthlySeries";
import type { ParsedDataset } from "@/lib/types";
import type { RequiredMonths } from "@/lib/requiredSeries";

export type SeriesDraft = Partial<Record<SeriesPurpose, { column?: string; representation?: SeriesRepresentation }>>;
const labels: Record<SeriesPurpose, string> = { "ipca-e": "IPCA-E", ipca: "IPCA", "ipca-15": "IPCA-15", selic: "SELIC", poupanca: "Poupança" };
const purposes: SeriesPurpose[] = ["ipca-e", "ipca", "ipca-15", "selic", "poupanca"];

export function detectedSeries(dataset: ParsedDataset, months: RequiredMonths = {}): SelectedSeriesMap {
  const result: SelectedSeriesMap = {};
  for (const purpose of purposes) {
    const found = identifySeries(dataset, purpose, months[purpose]);
    if (found.column && found.representation) result[purpose] = { column: found.column, representation: found.representation };
  }
  return result;
}

/** Exibe escolhas manuais somente quando a coluna ou seu formato não são identificáveis. */
export function ExactSeriesSelector({ dataset, required, months, value, onChange }: { dataset: ParsedDataset; required: SeriesPurpose[]; months: RequiredMonths; value: SeriesDraft; onChange: (purpose: SeriesPurpose, selection: SeriesDraft[SeriesPurpose]) => void }) {
  const detections = useMemo(() => Object.fromEntries(purposes.map((purpose) => [purpose, identifySeries(dataset, purpose, months[purpose])])) as Record<SeriesPurpose, ReturnType<typeof identifySeries>>, [dataset, months]);
  const lookup = useMemo(() => createMonthlyLookup(dataset), [dataset]);
  const options = dataset.columns.filter((_, index) => index !== dataset.dateColumn);
  return <section aria-label="Séries identificadas">
    <h3>Séries da tabela</h3>
    {required.includes("ipca-e") && required.includes("ipca") && <p>O período informado usa IPCA-E no regime anterior e IPCA no regime posterior. São duas séries diferentes.</p>}
    {required.map((purpose) => {
      const automatic = detections[purpose];
      const selection = value[purpose];
      const needsColumn = !automatic.column || Boolean(selection?.column && selection.column !== automatic.column);
      const selectedColumn = selection?.column ?? automatic.column;
      const needsFormat = !selection?.representation && !(selectedColumn && representationOf(selectedColumn));
      let coverageError = "";
      if (selection?.column && selection.representation) {
        try { for (const month of months[purpose] ?? []) monthlyFactor(dataset, { column: selection.column, representation: selection.representation }, month, labels[purpose], lookup); }
        catch (cause) { coverageError = cause instanceof Error ? cause.message : "Não foi possível verificar a cobertura da série."; }
      }
      return <div className="series-grid" key={purpose}>
        {!needsColumn && !needsFormat ? <p><strong>{labels[purpose]}:</strong> {selection?.column ?? automatic.column}</p> : <>
          {needsColumn && <label className="field-block"><span>Coluna de {labels[purpose]}</span><select value={selection?.column ?? ""} onChange={(event) => onChange(purpose, { column: event.target.value, representation: representationOf(event.target.value) ?? undefined })}><option value="">Selecione a série</option>{options.filter((column) => compatibleSeriesColumn(column, purpose)).map((column) => <option key={column} value={column}>{column}</option>)}</select></label>}
          {needsFormat && <label className="field-block"><span>Interpretação de {labels[purpose]}</span><select value={selection?.representation ?? ""} onChange={(event) => onChange(purpose, { ...selection, column: selection?.column ?? automatic.column ?? "", representation: (event.target.value || undefined) as SeriesRepresentation | undefined })}><option value="">Selecione o formato</option><option value="monthly-percent">Variação mensal em percentual</option><option value="monthly-factor">Fator mensal</option><option value="index-level">Fator acumulado ou número-índice</option><option value="cumulative-percent">Percentual acumulado</option></select></label>}
        </>}
        {coverageError && <p role="status">{coverageError}</p>}
      </div>;
    })}
  </section>;
}
