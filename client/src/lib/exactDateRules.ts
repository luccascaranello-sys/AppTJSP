/** Regras acordadas para a etapa anterior à expedição do requisitório. */
export type ExactNature = "geral" | "servidores" | "previdenciaria" | "tributaria" | "desapropriacao";
export type CorrectionRule = "ipca-e" | "selic" | "ipca";
export type InterestRule = "0.5-percent-month" | "1-percent-month" | "poupanca" | "taxa-legal" | "compensatorios" | "none";

export interface ExactRule { correction: CorrectionRule; interest: InterestRule }

/** Datas ISO válidas, início e fim inclusivos. */
export function rulesOnDate(nature: ExactNature, date: string): ExactRule {
  if (!["geral", "servidores", "previdenciaria", "tributaria", "desapropriacao"].includes(nature)) throw new Error("Natureza jurídica não reconhecida.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Informe uma data válida no formato AAAA-MM-DD.");
  const [year, month, day] = date.split("-").map(Number);
  const instant = new Date(Date.UTC(year, month - 1, day));
  if (year < 100 || instant.getUTCFullYear() !== year || instant.getUTCMonth() !== month - 1 || instant.getUTCDate() !== day) {
    throw new Error("Informe uma data válida no formato AAAA-MM-DD.");
  }
  if (date >= "2025-09-10") return { correction: "ipca", interest: "taxa-legal" };
  if (date >= "2022-01-01") return { correction: "selic", interest: "none" };
  if (nature === "desapropriacao") return { correction: "ipca-e", interest: "compensatorios" };
  if (nature === "tributaria") return { correction: "ipca-e", interest: "1-percent-month" };
  if (nature === "geral") {
    if (date <= "2003-01-10") return { correction: "ipca-e", interest: "0.5-percent-month" };
    if (date <= "2009-06-30") return { correction: "selic", interest: "none" };
    return { correction: "ipca-e", interest: "poupanca" };
  }
  if (nature === "servidores") {
    if (date <= "2001-07-31") return { correction: "ipca-e", interest: "1-percent-month" };
    if (date <= "2009-06-30") return { correction: "ipca-e", interest: "0.5-percent-month" };
    return { correction: "ipca-e", interest: "poupanca" };
  }
  if (nature === "previdenciaria") return { correction: "ipca-e", interest: date <= "2009-06-30" ? "1-percent-month" : "poupanca" };
  throw new Error("Natureza jurídica não reconhecida.");
}
