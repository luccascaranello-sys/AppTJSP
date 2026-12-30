import type { SelicTargetTable } from "./selicTarget";

export const BCB_HISTORY_URL = "https://www.bcb.gov.br/api/servico/sitebcb/historicotaxasjuros";
export const BCB_HISTORY_PAGE = "https://www.bcb.gov.br/controleinflacao/historicotaxasjuros";
const dateFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const MAX_BYTES = 2 * 1024 * 1024;

function civilDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)) throw new Error("Data inválida no histórico do Banco Central.");
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value.slice(0, 10)) throw new Error("Data inválida no histórico do Banco Central.");
  const parts = Object.fromEntries(dateFormatter.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Não preenche lacunas ou converte valores desconhecidos em taxas válidas. */
export function parseBcbTargetHistory(payload: unknown, consultedAt: Date): SelicTargetTable {
  if (!payload || typeof payload !== "object" || !("conteudo" in payload) || !Array.isArray(payload.conteudo) || payload.conteudo.length > 2000) throw new Error("Resposta do Banco Central em formato inesperado.");
  const today = civilDate(consultedAt.toISOString());
  const periods: SelicTargetTable["periods"] = [];
  for (const entry of payload.conteudo) {
    if (!entry || typeof entry !== "object") throw new Error("Registro inválido no histórico do Banco Central.");
    const from = civilDate(entry.DataInicioVigencia);
    if (from < "2009-01-01" || from > today) continue;
    const to = entry.DataFimVigencia === null ? today : civilDate(entry.DataFimVigencia);
    if (typeof entry.MetaSelic !== "number" || !Number.isFinite(entry.MetaSelic) || entry.MetaSelic < 0 || entry.MetaSelic > 100 || to < from) throw new Error(`Meta SELIC inválida no histórico do Banco Central a partir de ${from}.`);
    periods.push({ from, to, annualPercent: entry.MetaSelic });
  }
  periods.sort((a, b) => a.from.localeCompare(b.from));
  if (!periods.length) throw new Error("O Banco Central não retornou histórico suficiente da meta SELIC.");
  for (let i = 1; i < periods.length; i++) if (periods[i].from <= periods[i - 1].to) throw new Error("O histórico do Banco Central contém períodos de meta sobrepostos.");
  return { fileName: `Banco Central (${BCB_HISTORY_PAGE}; consulta ${consultedAt.toISOString()})`, periods };
}

/** Endereço fixo e identificador aleatório descartável; não transmite dados do caso. */
export async function fetchBcbTargets(): Promise<SelicTargetTable> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const url = new URL(BCB_HISTORY_URL);
    url.searchParams.set("consulta", crypto.randomUUID());
    const response = await fetch(url.toString(), { method: "GET", mode: "cors", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", signal: controller.signal });
    if (!response.ok) throw new Error(`Banco Central retornou HTTP ${response.status}.`);
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Resposta vazia do Banco Central.");
    const decoder = new TextDecoder();
    let size = 0;
    let text = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) { await reader.cancel(); throw new Error("Resposta do Banco Central excede o limite de leitura."); }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally { reader.releaseLock(); }
    return parseBcbTargetHistory(JSON.parse(text), new Date());
  } catch (error) {
    const detail = error instanceof TypeError ? "falha de conexão ou acesso ao serviço" : error instanceof Error && error.name !== "AbortError" ? error.message : "tempo de espera excedido";
    throw new Error(`Não foi possível consultar a meta SELIC no Banco Central (${detail}). Verifique sua conexão e tente novamente.`);
  } finally { clearTimeout(timeout); }
}
