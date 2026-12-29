import { parseBrazilianAmount } from "./calculator";
import type { ExpropriationDraft } from "../components/ExpropriationFields";
import type { ExpropriationCase } from "./expropriation";

export function parseExpropriationDraft(draft: ExpropriationDraft, endDate: string): ExpropriationCase {
  if (!draft.kind || !draft.taking || !draft.possessionDate || (draft.taking === "indirect" && !draft.titleDate) || !endDate || !draft.offer.trim() || !draft.award.trim() || !draft.lostProfits || !draft.socialExclusion || !draft.annualRate.trim()) {
    throw new Error("Preencha todos os dados de desapropriação para decidir os juros compensatórios.");
  }
  const offer = parseBrazilianAmount(draft.offer);
  const award = parseBrazilianAmount(draft.award);
  const rateText = draft.annualRate.trim().replace(",", ".");
  const annualRatePercent = /^\d+(?:\.\d+)?$/.test(rateText) ? Number(rateText) : NaN;
  if (!Number.isFinite(offer) || offer < 0 || !Number.isFinite(award) || award <= 0) throw new Error("Informe oferta e valor fixado válidos.");
  if (!Number.isFinite(annualRatePercent) || annualRatePercent < 0 || annualRatePercent > (draft.kind === "common" ? 6 : 100)) throw new Error(draft.kind === "common" ? "A taxa anual deve estar entre 0% e 6%." : "Informe a taxa anual válida do TDA.");
  return { kind: draft.kind, taking: draft.taking, possessionDate: draft.possessionDate, titleDate: draft.titleDate, endDate, offer, award, annualRatePercent, lostProfitsProven: draft.lostProfits === "yes", socialFunctionExclusion: draft.socialExclusion === "yes" };
}
