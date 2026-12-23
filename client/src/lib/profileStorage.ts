import { NATURE_OPTIONS } from "./natureRules";
import type { ChargeRule, CreditNature, NatureProfile, PeriodRule, SeriesFormat } from "./types";

const SERIES_FORMATS: SeriesFormat[] = ["", "monthly-percent", "monthly-factor", "index-level"];
const INTEREST_FORMATS = [...SERIES_FORMATS, "none"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === "string" && options.includes(value as T);
}

function isChargeRule(value: unknown): value is ChargeRule {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && value.id.length > 0
    && typeof value.label === "string"
    && typeof value.fromMonth === "string" && typeof value.toMonth === "string"
    && typeof value.column === "string" && isOneOf(value.format, SERIES_FORMATS)
    && isOneOf(value.method, ["simple", "compound"])
    && isOneOf(value.base, ["original", "corrected"]);
}

function isPeriodRule(value: unknown): value is PeriodRule {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && value.id.length > 0
    && typeof value.label === "string"
    && typeof value.fromMonth === "string" && typeof value.toMonth === "string"
    && typeof value.correctionColumn === "string" && isOneOf(value.correctionFormat, SERIES_FORMATS)
    && typeof value.interestColumn === "string" && isOneOf(value.interestFormat, INTEREST_FORMATS)
    && isOneOf(value.interestMethod, ["simple", "compound"])
    && isOneOf(value.interestBase, ["original", "corrected"])
    && Array.isArray(value.additionalCharges) && value.additionalCharges.every(isChargeRule);
}

function hasUniqueIds(segments: PeriodRule[]): boolean {
  const segmentIds = new Set<string>();
  const chargeIds = new Set<string>();
  for (const segment of segments) {
    if (segmentIds.has(segment.id)) return false;
    segmentIds.add(segment.id);
    for (const charge of segment.additionalCharges) {
      if (chargeIds.has(charge.id)) return false;
      chargeIds.add(charge.id);
    }
  }
  return true;
}

function validSegments(value: unknown): value is PeriodRule[] {
  return Array.isArray(value) && value.length > 0 && value.every(isPeriodRule) && hasUniqueIds(value);
}

export function restoreProfiles(
  raw: string | null,
  defaults: Record<CreditNature, NatureProfile>,
): Record<CreditNature, NatureProfile> {
  if (!raw) return defaults;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return defaults;
    const restored = { ...defaults };
    for (const { id } of NATURE_OPTIONS) {
      const candidate = parsed[id];
      if (!isRecord(candidate) || !validSegments(candidate.segments)) continue;
      restored[id] = {
        nature: id,
        monthPolicy: isOneOf(candidate.monthPolicy, ["", "full-months-only"])
          ? candidate.monthPolicy : "",
        roundingPolicy: isOneOf(candidate.roundingPolicy, ["", "full-precision"])
          ? candidate.roundingPolicy : "",
        reviewedAdditionalCharges: typeof candidate.reviewedAdditionalCharges === "boolean"
          ? candidate.reviewedAdditionalCharges : false,
        segments: candidate.segments,
      };
    }
    return restored;
  } catch {
    return defaults;
  }
}
