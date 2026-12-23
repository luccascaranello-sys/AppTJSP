import type { CalculationResult, CreditNature, LegalPeriodId, NatureCriteria, NatureProfile, ParsedDataset, PeriodMapping, PeriodRule, SeriesFormat } from "./types";
import { monthsCoveredByPolicy } from "./calculator";
import { FORMAT_OPTIONS } from "./natureRules";

export const LEGAL_PERIODS: Array<{ id: LegalPeriodId; title: string; defaultStart: string | null; defaultEnd: string | null }> = [
  { id: "pre-ec113", title: "Até 12/2021 (inclusive) — regime anterior à EC 113/2021", defaultStart: null, defaultEnd: "2021-12" },
  { id: "ec113-original", title: "01/2022 a 09/2025 — redação original da EC 113/2021", defaultStart: "2022-01", defaultEnd: "2025-09" },
  { id: "post-ec136", title: "A partir de 10/2025 — fase pré-requisitório", defaultStart: "2025-10", defaultEnd: null },
];

export const NATURE_RULE_CATALOG: Record<CreditNature, {
  title: string;
  preSummary: string;
  middleSummary: string;
  postSummary: string;
  caveats: string[];
}> = {
  tributaria: {
    title: "Tributária",
    preSummary: "IPCA-E como correção monetária; juros de mora separados conforme a natureza do débito e os critérios do Tema 905/STJ.",
    middleSummary: "SELIC uma única vez, sem cumular correção ou juros adicionais.",
    postSummary: "IPCA mensal como correção monetária + juros SELIC − IPCA.",
    caveats: [],
  },
  previdenciaria: {
    title: "Previdenciária",
    preSummary: "IPCA-E como correção monetária; juros de mora separados conforme a natureza do débito e os critérios do Tema 905/STJ.",
    middleSummary: "SELIC uma única vez, sem cumular correção ou juros adicionais.",
    postSummary: "IPCA mensal como correção monetária + juros SELIC − IPCA.",
    caveats: [],
  },
  desapropriacao: {
    title: "Desapropriação",
    preSummary: "IPCA-E como correção monetária; juros de mora separados conforme a natureza do débito e os critérios do Tema 905/STJ.",
    middleSummary: "SELIC uma única vez, sem cumular correção ou juros adicionais.",
    postSummary: "IPCA mensal como correção monetária + juros SELIC − IPCA.",
    caveats: [],
  },
  geral: {
    title: "Cumprimento geral",
    preSummary: "IPCA-E como correção monetária; juros de mora separados conforme a natureza do débito e os critérios do Tema 905/STJ.",
    middleSummary: "SELIC uma única vez, sem cumular correção ou juros adicionais.",
    postSummary: "IPCA mensal como correção monetária + juros SELIC − IPCA.",
    caveats: [],
  },
};

export const LEGAL_RATE_COLUMN = "__conta_publica_taxa_legal_selic_menos_ipca__";

const PERIOD_IDS: LegalPeriodId[] = ["pre-ec113", "ec113-original", "post-ec136"];
const EMPTY_MAPPING = (): PeriodMapping & { fromMonth: string; toMonth: string } => ({
  fromMonth: "", toMonth: "", correctionColumn: "", correctionFormat: "", interestColumn: "", interestFormat: "", interestMethod: "", interestBase: "", selicColumn: "", selicFormat: "",
});

function monthOf(date: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(0, 7) : "";
}

function completeMonthBounds(startDate: string, endDate: string): { start: string; end: string } {
  if (!startDate || !endDate) return { start: "", end: "" };
  try {
    const months = monthsCoveredByPolicy(startDate, endDate, "full-months-only");
    return { start: months[0] ?? "", end: months.at(-1) ?? "" };
  } catch {
    return { start: "", end: "" };
  }
}

function between(start: string, end: string, min: string | null, max: string | null): { fromMonth: string; toMonth: string } {
  if (!start || !end) return { fromMonth: "", toMonth: "" };
  const fromMonth = min && min > start ? min : start;
  const toMonth = max && max < end ? max : end;
  return fromMonth <= toMonth ? { fromMonth, toMonth } : { fromMonth: "", toMonth: "" };
}

function defaultIntervals(startDate: string, endDate: string): NatureCriteria["periods"] {
  const { start, end } = completeMonthBounds(startDate, endDate);
  const ranges = {
    "pre-ec113": between(start, end, null, "2021-12"),
    "ec113-original": between(start, end, "2022-01", "2025-09"),
    "post-ec136": between(start, end, "2025-10", null),
  };
  return {
    "pre-ec113": { ...EMPTY_MAPPING(), ...ranges["pre-ec113"] },
    "ec113-original": { ...EMPTY_MAPPING(), ...ranges["ec113-original"] },
    "post-ec136": { ...EMPTY_MAPPING(), ...ranges["post-ec136"] },
  };
}

function monthIncluded(start: string, end: string, month: string): boolean {
  return Boolean(start && end && start <= month && month <= end);
}

function withRanges(criteria: NatureCriteria, startDate: string, endDate: string): NatureCriteria["periods"] {
  const periods = defaultIntervals(startDate, endDate);
  const { start, end } = completeMonthBounds(startDate, endDate);
  const preEnd = "2021-12";
  const middleStart = "2022-01";
  const middleEnd = "2025-09";
  const postStart = "2025-10";
  periods["pre-ec113"] = { ...periods["pre-ec113"], ...between(start, end, null, preEnd) };
  periods["ec113-original"] = { ...periods["ec113-original"], ...between(start, end, middleStart, middleEnd) };
  periods["post-ec136"] = { ...periods["post-ec136"], ...between(start, end, postStart, null) };
  return {
    "pre-ec113": { ...criteria.periods["pre-ec113"], fromMonth: periods["pre-ec113"].fromMonth, toMonth: periods["pre-ec113"].toMonth },
    "ec113-original": { ...criteria.periods["ec113-original"], fromMonth: periods["ec113-original"].fromMonth, toMonth: periods["ec113-original"].toMonth },
    "post-ec136": { ...criteria.periods["post-ec136"], fromMonth: periods["post-ec136"].fromMonth, toMonth: periods["post-ec136"].toMonth },
  };
}

export function createNatureCriteria(nature: CreditNature, startDate: string, endDate: string): NatureCriteria {
  const criteria: NatureCriteria = {
    nature,
    requisitionPhase: "",
    monthPolicy: "full-months-only",
    roundingPolicy: "full-precision",
    periods: defaultIntervals(startDate, endDate),
  };
  criteria.periods = withRanges(criteria, startDate, endDate);
  return criteria;
}

export function refreshDefaultIntervals(criteria: NatureCriteria, startDate: string, endDate: string): NatureCriteria {
  return { ...criteria, periods: withRanges(criteria, startDate, endDate) };
}



export interface LegalRuleSpec {
  available: boolean;
  indexLabel: string;
  normativeBasis: string;
  caveat: string;
  interestKind: "none" | "series" | "legal";
}


export function legalRuleSpec(criteria: NatureCriteria, period: LegalPeriodId): LegalRuleSpec {
  if (period === "ec113-original") return {
    available: true,
    indexLabel: "SELIC — índice único",
    normativeBasis: "SELIC única para correção monetária e juros de mora, conforme a redação original da EC nº 113/2021.",
    caveat: "Não somar IPCA, IPCA-E ou juros separados no mesmo período em que a SELIC funciona como índice único.",
    interestKind: "none",
  };

  if (period === "pre-ec113") {
    return {
      available: true,
      indexLabel: "IPCA-E/IBGE — correção monetária",
      normativeBasis: "Até 12/2021, inclusive: IPCA-E/IBGE para correção monetária e juros de mora separados conforme a natureza do débito e os critérios do Tema 905/STJ.",
      caveat: "A correção monetária é IPCA-E. Os juros de mora são configurados separadamente conforme a natureza do débito e os critérios do Tema 905/STJ.",
      interestKind: "series",
    };
  }

  if (period === "post-ec136") return {
    available: true,
    indexLabel: "IPCA/IBGE — correção monetária",
    normativeBasis: "Critério obrigatório desta versão: IPCA mensal para correção monetária e juros calculados separadamente pela diferença SELIC − IPCA, conforme os critérios do Código Civil e da EC nº 136/2025, a partir de 10/2025 e antes da expedição do requisitório.",
    caveat: "A correção monetária utiliza IPCA mensal (não IPCA-E). Os juros são calculados separadamente por SELIC − IPCA.",
    interestKind: "legal",
  };

  return { available: false, indexLabel: "Critério não disponível", normativeBasis: "A regra não está definida nesta versão.", caveat: "Bloqueado para evitar extrapolação ou preenchimento de lacuna.", interestKind: "none" };
}

function periodLabel(id: LegalPeriodId): string {
  return LEGAL_PERIODS.find((item) => item.id === id)?.title ?? id;
}

export function buildNatureProfile(criteria: NatureCriteria): NatureProfile {
  const segments: PeriodRule[] = [];
  for (const id of PERIOD_IDS) {
    const mapping = criteria.periods[id];
    if (!mapping.fromMonth && !mapping.toMonth) continue;
    const spec = legalRuleSpec(criteria, id);
    if (!spec.available) continue;
    const isUniqueSelic = id === "ec113-original";
    const correctionColumn = mapping.correctionColumn;
    const correctionFormat = mapping.correctionFormat;
    const legalInterest = spec.interestKind === "legal";
    const interestFormat = isUniqueSelic ? "none" : legalInterest ? "monthly-percent" : mapping.interestFormat;
    const interestColumn = isUniqueSelic ? "" : legalInterest ? LEGAL_RATE_COLUMN : mapping.interestColumn;
    const interestMethod = mapping.interestMethod === "compound" ? "compound" : "simple";
    const interestBase = mapping.interestBase === "corrected" ? "corrected" : "original";
    const interestLabel = isUniqueSelic ? "Sem juros em separado — SELIC única" : legalInterest ? "Taxa legal do art. 406 do Código Civil (SELIC − IPCA)" : mapping.interestColumn;
    const interestSourceDescription = legalInterest
      ? `SELIC da coluna “${mapping.selicColumn}” menos IPCA mensal da coluna de correção “${mapping.correctionColumn}”; a correção monetária usa esse mesmo IPCA mensal.`
      : isUniqueSelic ? "A SELIC atua uma única vez como índice que engloba correção e juros." : mapping.interestColumn;
    segments.push({
      id,
      label: periodLabel(id),
      fromMonth: mapping.fromMonth,
      toMonth: mapping.toMonth,
      correctionColumn,
      correctionFormat,
      interestColumn,
      interestFormat,
      interestMethod,
      interestBase,
      additionalCharges: [],
      correctionLabel: spec.indexLabel,
      normativeBasis: spec.normativeBasis,
      interpretationCaveat: spec.caveat,
      interestLabel,
      interestSourceDescription,
    });
  }
  return {
    nature: criteria.nature,
    monthPolicy: criteria.monthPolicy,
    roundingPolicy: criteria.roundingPolicy,
    reviewedAdditionalCharges: true,
    segments,
  };
}

function monthlyRate(month: string, column: string, format: SeriesFormat, rows: Map<string, Record<string, number | null>>): number | null {
  if (!column || !format) return null;
  const current = rows.get(month)?.[column];
  if (current === null || current === undefined || !Number.isFinite(current)) return null;
  if (format === "monthly-percent") return current / 100;
  if (format === "monthly-factor") return current > 0 ? current - 1 : null;
  const [year, monthValue] = month.split("-").map(Number);
  const priorMonth = monthValue === 1 ? `${String(year - 1).padStart(4, "0")}-12` : `${String(year).padStart(4, "0")}-${String(monthValue - 1).padStart(2, "0")}`;
  const prior = rows.get(priorMonth)?.[column];
  return prior !== null && prior !== undefined && Number.isFinite(prior) && prior > 0 && current > 0 ? current / prior - 1 : null;
}

export function deriveLegalRateDataset(dataset: ParsedDataset, criteria: NatureCriteria): ParsedDataset {
  const post = criteria.periods["post-ec136"];
  const used = Boolean(post.fromMonth || post.toMonth);
  if (!used) return dataset;
  if (dataset.columns.includes(LEGAL_RATE_COLUMN)) throw new Error("A planilha já contém uma coluna reservada ao cálculo derivado da taxa legal. Renomeie a coluna na fonte ou escolha outra tabela.");
  const rows = new Map(dataset.records.map((record) => [record.month, record.values]));
  return {
    ...dataset,
    records: dataset.records.map((record) => {
      const ipca = monthlyRate(record.month, post.correctionColumn, post.correctionFormat, rows);
      const selic = monthlyRate(record.month, post.selicColumn, post.selicFormat, rows);
      const rate = ipca === null || selic === null ? null : (selic - ipca) * 100;
      return { ...record, values: { ...record.values, [LEGAL_RATE_COLUMN]: rate } };
    }),
  };
}

function isValidMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function rangesOverlap(a: { fromMonth: string; toMonth: string }, b: { fromMonth: string; toMonth: string }): boolean {
  return Boolean(a.fromMonth && a.toMonth && b.fromMonth && b.toMonth && a.fromMonth <= b.toMonth && b.fromMonth <= a.toMonth);
}

export function validateNatureCriteria(criteria: NatureCriteria, startDate: string, endDate: string): string[] {
  const issues: string[] = [];
  if (!criteria.requisitionPhase) issues.push("Declare se o requisitório ainda não foi expedido. O escopo do aplicativo termina antes da expedição.");
  if (criteria.requisitionPhase === "requisition-issued") issues.push("Requisitório já expedido: esta ferramenta não calcula a fase posterior à expedição. Nenhum resultado ou minuta foi gerado.");
  if (criteria.monthPolicy !== "full-months-only") issues.push("Convenção técnica mensal inválida; o aplicativo aceita apenas competências-calendário completas e não faz rateio diário.");
  if (criteria.roundingPolicy !== "full-precision") issues.push("Convenção aritmética inválida; o aplicativo mantém precisão integral entre competências e arredonda somente para apresentação monetária.");

  const startMonth = monthOf(startDate);
  const endMonth = monthOf(endDate);
  const expectedRanges = defaultIntervals(startDate, endDate);
  for (const id of PERIOD_IDS) {
    const actual = criteria.periods[id];
    const expected = expectedRanges[id];
    if (actual.fromMonth !== expected.fromMonth || actual.toMonth !== expected.toMonth) {
      issues.push(`${periodLabel(id)}: a faixa temporal é fixa e não pode ser alterada; use os marcos 12/2021, 01/2022, 09/2025 e 10/2025 definidos pelo sistema.`);
    }
  }
  for (const id of PERIOD_IDS) {
    const range = criteria.periods[id];
    if (Boolean(range.fromMonth) !== Boolean(range.toMonth)) issues.push(`${periodLabel(id)}: informe competência inicial e final, ou deixe ambas vazias.`);
    if (!range.fromMonth || !range.toMonth) continue;
    if (!isValidMonth(range.fromMonth) || !isValidMonth(range.toMonth)) issues.push(`${periodLabel(id)}: as competências devem ter formato válido AAAA-MM.`);
    else if (range.fromMonth > range.toMonth) issues.push(`${periodLabel(id)}: a competência inicial é posterior à final.`);
    if (startMonth && range.fromMonth < startMonth || endMonth && range.toMonth > endMonth) issues.push(`${periodLabel(id)}: o intervalo está fora do termo inicial/final informado.`);
  }
  for (let left = 0; left < PERIOD_IDS.length; left += 1) {
    for (let right = left + 1; right < PERIOD_IDS.length; right += 1) {
      if (rangesOverlap(criteria.periods[PERIOD_IDS[left]], criteria.periods[PERIOD_IDS[right]])) issues.push(`Há sobreposição entre “${periodLabel(PERIOD_IDS[left])}” e “${periodLabel(PERIOD_IDS[right])}”.`);
    }
  }

  let activeMonths: string[] = [];
  if (criteria.monthPolicy === "full-months-only" && startDate && endDate) {
    try { activeMonths = monthsCoveredByPolicy(startDate, endDate, criteria.monthPolicy); }
    catch { activeMonths = []; }
  }
  if (startMonth && endMonth && !activeMonths.length) issues.push("O intervalo não contém competência-calendário completa. Os meses parciais inicial/final não são rateados; nenhum resultado ou minuta será gerado.");
  for (const id of PERIOD_IDS) {
    const range = criteria.periods[id];
    const applies = activeMonths.some((month) => monthIncluded(range.fromMonth, range.toMonth, month));
    if (!applies) continue;
    const spec = legalRuleSpec(criteria, id);
    if (!spec.available) issues.push(`${periodLabel(id)}: ${spec.caveat}`);
    const mapping = range;
    if (!mapping.correctionColumn || !mapping.correctionFormat) issues.push(`${periodLabel(id)}: selecione a série de correção da tabela e seu formato.`);
    const normalizedColumn = (column: string) => column.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const correctionName = normalizedColumn(mapping.correctionColumn);
    const hasIndex = (name: string, index: "ipca" | "ipca-e" | "selic") => {
      const target = normalizedColumn(name);
      if (index === "ipca") return /\bipca\b/.test(target) && !/\bipca e\b/.test(target);
      if (index === "ipca-e") return /\bipca e\b/.test(target) || /\bipcae\b/.test(target);
      return new RegExp(`\\b${index}\\b`).test(target);
    };
    let expectedCorrection: "ipca" | "ipca-e" | "selic" | null = null;
    if (id === "ec113-original") expectedCorrection = "selic";
    else if (id === "pre-ec113") expectedCorrection = "ipca-e";
    else if (id === "post-ec136") expectedCorrection = "ipca";
    if (mapping.correctionColumn && expectedCorrection && !hasIndex(correctionName, expectedCorrection)) {
      issues.push(`${periodLabel(id)}: a coluna selecionada não identifica ${expectedCorrection === "ipca-e" ? "IPCA-E" : expectedCorrection.toUpperCase()}. Escolha a série correta da tabela; não será rotulada como outro índice.`);
    }
    if (spec.interestKind === "series" && (!mapping.interestFormat || mapping.interestFormat === "none")) issues.push(`${periodLabel(id)}: selecione a série de juros de mora correspondente à natureza do débito, conforme o Tema 905/STJ.`);
    if (spec.interestKind === "series" && mapping.interestFormat && mapping.interestFormat !== "none" && !mapping.interestColumn) issues.push(`${periodLabel(id)}: selecione a coluna da série de juros.`);
    if (spec.interestKind === "series" && mapping.interestColumn && mapping.interestColumn === mapping.correctionColumn) issues.push(`${periodLabel(id)}: a coluna de juros deve ser diferente da coluna IPCA-E de correção monetária.`);
    if (spec.interestKind === "series" && mapping.interestFormat && mapping.interestFormat !== "none" && (!mapping.interestMethod || !mapping.interestBase)) issues.push(`${periodLabel(id)}: selecione incidência e base dos juros declarados.`);
    if (spec.interestKind === "legal" && (!mapping.selicColumn || !mapping.selicFormat)) issues.push(`${periodLabel(id)}: o período exige a série mensal da SELIC para calcular os juros SELIC − IPCA, além do IPCA mensal já selecionado para correção.`);
    if (spec.interestKind === "legal" && (!mapping.interestMethod || !mapping.interestBase)) issues.push(`${periodLabel(id)}: selecione a incidência e a base dos juros; esses parâmetros não foram presumidos pelo aplicativo.`);
    if (spec.interestKind === "legal" && mapping.selicColumn && !hasIndex(normalizedColumn(mapping.selicColumn), "selic")) issues.push(`${periodLabel(id)}: a coluna da taxa legal deve ser identificada como SELIC na planilha.`);
  }

  if (activeMonths.length) {
    for (const month of activeMonths) {
      const matches = PERIOD_IDS.filter((id) => monthIncluded(criteria.periods[id].fromMonth, criteria.periods[id].toMonth, month));
      if (matches.length === 0) issues.push(`Lacuna de regra para ${month}; confira os intervalos configurados.`);
      if (matches.length > 1) issues.push(`Sobreposição de regras em ${month}.`);
    }
  }
  return [...new Set(issues)];
}

export function natureCaveats(criteria: NatureCriteria, result: CalculationResult, installmentCount: number): string[] {
  const caveats = new Set<string>();
  NATURE_RULE_CATALOG[criteria.nature].caveats.forEach((caveat) => caveats.add(caveat));
  result.rows.forEach((row) => { if (row.interpretationCaveat) caveats.add(row.interpretationCaveat); });
  if (result.rows.some((row) => row.month === "2021-12")) caveats.add("A competência 12/2021 foi atribuída automaticamente ao regime anterior à EC 113/2021, conforme regra de transição mensal adotada pelo sistema.");
  if (result.rows.some((row) => row.month === "2025-09")) caveats.add("A competência 09/2025 foi atribuída automaticamente à redação original da EC 113/2021; a regra pós-EC 136/2025 começa em 10/2025.");
  caveats.add("Convenção técnica fixa: só competências-calendário completas entre os termos são calculadas; meses parciais inicial/final são excluídos, sem rateio diário.");
  caveats.add("Convenção aritmética fixa: sem arredondamento intermediário; arredondamento monetário somente na apresentação em centavos, com a precisão numérica do navegador.");
  if (criteria.requisitionPhase === "pre-requisition") caveats.add("A fase pré-requisitório foi declarada pelo usuário. O aplicativo não recebe data de expedição nem calcula a atualização posterior à expedição; confirme que o termo final não a ultrapassa.");
  if (installmentCount > 0) caveats.add("As competências foram desagregadas e calculadas individualmente pelo motor; a apresentação consolida o período e o valor, sem exibir uma linha por parcela.");
  return [...caveats];
}

export function periodDisplayName(period: LegalPeriodId): string {
  return periodLabel(period);
}

export function availableSeriesFormats(): SeriesFormat[] {
  return FORMAT_OPTIONS.map((option) => option.value);
}
