export type CreditNature = "tributaria" | "previdenciaria" | "desapropriacao" | "geral";

export type SeriesFormat = "monthly-percent" | "monthly-factor" | "index-level" | "";
export type InterestMethod = "simple" | "compound";
export type InterestBase = "original" | "corrected";
export type MonthPolicy = "full-months-only" | "";
export type RoundingPolicy = "full-precision" | "";
export type LegalPeriodId = "pre-ec113" | "ec113-original" | "post-ec136";
export type RequisitionPhase = "" | "pre-requisition" | "requisition-issued";

export interface MonthlyRecord {
  month: string;
  values: Record<string, number | null>;
  rowNumber: number;
}

export interface ParsedDataset {
  fileName: string;
  sheetName: string;
  headerRow: number;
  dateColumn: number;
  columns: string[];
  records: MonthlyRecord[];
  warnings: string[];
  pageCount?: number;
}

export interface ChargeRule {
  id: string;
  label: string;
  fromMonth: string;
  toMonth: string;
  column: string;
  format: SeriesFormat;
  method: InterestMethod;
  base: InterestBase;
}

export interface PeriodRule {
  id: string;
  label: string;
  fromMonth: string;
  toMonth: string;
  correctionColumn: string;
  correctionFormat: SeriesFormat;
  interestColumn: string;
  interestFormat: SeriesFormat | "none";
  interestMethod: InterestMethod;
  interestBase: InterestBase;
  additionalCharges: ChargeRule[];
  correctionLabel?: string;
  normativeBasis?: string;
  interpretationCaveat?: string;
  interestLabel?: string;
  interestSourceDescription?: string;
}

export interface PeriodMapping {
  correctionColumn: string;
  correctionFormat: SeriesFormat;
  interestColumn: string;
  interestFormat: SeriesFormat | "none" | "";
  interestMethod: InterestMethod | "";
  interestBase: InterestBase | "";
  selicColumn: string;
  selicFormat: SeriesFormat;
}

export interface NatureCriteria {
  nature: CreditNature;
  requisitionPhase: RequisitionPhase;
  monthPolicy: MonthPolicy;
  roundingPolicy: RoundingPolicy;
  periods: Record<LegalPeriodId, PeriodMapping & { fromMonth: string; toMonth: string }>;
}

export interface NatureProfile {
  nature: CreditNature;
  monthPolicy: MonthPolicy;
  roundingPolicy: RoundingPolicy;
  reviewedAdditionalCharges: boolean;
  segments: PeriodRule[];
}

export interface CalculationInput {
  originalAmount: number;
  startDate: string;
  endDate: string;
  nature: CreditNature;
  profile: NatureProfile;
  dataset: ParsedDataset;
}

export interface CalculationRow {
  month: string;
  segment: string;
  installmentLabel?: string;
  correctionSeries: string;
  correctionIndexLabel: string;
  correctionFormat: SeriesFormat;
  correctionRate: number;
  correctionFactor: number;
  principalBefore: number;
  correctionAmount: number;
  correctedPrincipal: number;
  interestSeries: string;
  interestSourceDescription: string;
  normativeBasis: string;
  interpretationCaveat: string;
  interestFormat: PeriodRule["interestFormat"];
  interestMethod: InterestMethod;
  interestBase: InterestBase;
  interestRate: number;
  interestAmount: number;
  accruedInterest: number;
  charges: Array<{
    label: string;
    series: string;
    format: SeriesFormat;
    method: InterestMethod;
    base: InterestBase;
    rate: number;
    amount: number;
    accrued: number;
  }>;
  accumulated: number;
}

export interface CalculationSource {
  fileName: string;
  sheetName: string;
  headerRow: number;
  dateColumnName: string;
}

export interface InstallmentSummary {
  label: string;
  originalAmount: number;
  startDate: string;
  correctedPrincipal: number;
  interestTotal: number;
  chargesTotal: number;
  total: number;
}

export interface CalculationResult {
  originalAmount: number;
  correctedPrincipal: number;
  interestTotal: number;
  chargesTotal: number;
  total: number;
  rows: CalculationRow[];
  policyLabel: string;
  roundingLabel: string;
  source: CalculationSource;
  coverageStart: string;
  coverageEnd: string;
  installments?: InstallmentSummary[];
}

export interface ValidationIssue {
  field: string;
  message: string;
}
