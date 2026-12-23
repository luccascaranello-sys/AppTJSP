import type { CreditNature, NatureProfile, PeriodRule, SeriesFormat } from "./types";

export const NATURE_OPTIONS: Array<{ id: CreditNature; label: string }> = [
  { id: "tributaria", label: "Tributária" },
  { id: "previdenciaria", label: "Previdenciária" },
  { id: "desapropriacao", label: "Desapropriação" },
  { id: "geral", label: "Cumprimento geral" },
];

export const FORMAT_OPTIONS: Array<{ value: SeriesFormat; label: string; description: string }> = [
  { value: "monthly-percent", label: "Variação mensal (%)", description: "Ex.: 0,45 representa 0,45% no mês." },
  { value: "monthly-factor", label: "Fator mensal", description: "Ex.: 1,0045 representa o fator aplicado naquela competência." },
  { value: "index-level", label: "Nível do número-índice", description: "A variação é calculada por valor do mês dividido pelo mês anterior; exige a linha-base anterior." },
];

export function makeBlankPeriod(id = crypto.randomUUID()): PeriodRule {
  return {
    id,
    label: "",
    fromMonth: "",
    toMonth: "",
    correctionColumn: "",
    correctionFormat: "",
    interestColumn: "",
    interestFormat: "",
    interestMethod: "simple",
    interestBase: "original",
    additionalCharges: [],
    correctionLabel: "",
    normativeBasis: "",
    interpretationCaveat: "",
    interestLabel: "",
    interestSourceDescription: "",
  };
}

export function makeBlankProfiles(): Record<CreditNature, NatureProfile> {
  return {
    tributaria: { nature: "tributaria", monthPolicy: "", roundingPolicy: "", reviewedAdditionalCharges: false, segments: [makeBlankPeriod()] },
    previdenciaria: { nature: "previdenciaria", monthPolicy: "", roundingPolicy: "", reviewedAdditionalCharges: false, segments: [makeBlankPeriod()] },
    desapropriacao: { nature: "desapropriacao", monthPolicy: "", roundingPolicy: "", reviewedAdditionalCharges: false, segments: [makeBlankPeriod()] },
    geral: { nature: "geral", monthPolicy: "", roundingPolicy: "", reviewedAdditionalCharges: false, segments: [makeBlankPeriod()] },
  };
}
