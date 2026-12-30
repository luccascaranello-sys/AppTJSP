import { afterEach, describe, expect, it, vi } from "vitest";
import { BCB_HISTORY_URL, fetchBcbTargets, parseBcbTargetHistory } from "./bcbTarget";
import { calculateExactInstallment } from "./exactCalculation";
import type { ParsedDataset } from "./types";

const history = { conteudo: [
  { DataInicioVigencia: "2012-05-31T03:00:00Z", DataFimVigencia: "2012-07-11T03:00:00Z", MetaSelic: 8.5 },
  { DataInicioVigencia: "2012-04-19T03:00:00Z", DataFimVigencia: "2012-05-30T03:00:00Z", MetaSelic: 9 },
] };

afterEach(() => vi.unstubAllGlobals());

describe("histórico oficial da meta SELIC", () => {
  it("usa a data brasileira e organiza os períodos reais do Copom", () => {
    const value = parseBcbTargetHistory(history, new Date("2026-12-30T15:00:00Z"));
    expect(value.periods).toEqual([{ from: "2012-04-19", to: "2012-05-30", annualPercent: 9 }, { from: "2012-05-31", to: "2012-07-11", annualPercent: 8.5 }]);
    expect(value.fileName).toContain("historicotaxasjuros");
  });
  it("recusa datas, metas e períodos sobrepostos inválidos", () => {
    expect(() => parseBcbTargetHistory({ conteudo: [{ ...history.conteudo[0], MetaSelic: null }] }, new Date())).toThrow(/inválida/);
    expect(() => parseBcbTargetHistory({ conteudo: [{ ...history.conteudo[0], DataInicioVigencia: "erro" }] }, new Date())).toThrow(/Data inválida/);
    expect(() => parseBcbTargetHistory({ conteudo: [history.conteudo[0], history.conteudo[0]] }, new Date())).toThrow(/sobrepostos/);
  });
  it("consulta endereço fixo sem dados do caso, cookies ou referência e sem cache local", async () => {
    const mock = vi.fn().mockResolvedValue(new Response(JSON.stringify(history), { status: 200 }));
    vi.stubGlobal("fetch", mock);
    const result = await fetchBcbTargets();
    expect(result.periods).toHaveLength(2);
    expect(mock).toHaveBeenCalledOnce();
    const requested = new URL(mock.mock.calls[0][0]);
    expect(`${requested.origin}${requested.pathname}`).toBe(BCB_HISTORY_URL);
    expect([...requested.searchParams.keys()]).toEqual(["consulta"]);
    expect(requested.searchParams.get("consulta")).toMatch(/^[0-9a-f-]{36}$/);
    expect(mock.mock.calls[0][1]).toMatchObject({ method: "GET", credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error" });
  });
  it("usa um identificador novo em cada consulta para evitar reutilização de cache", async () => {
    const mock = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(history), { status: 200 })));
    vi.stubGlobal("fetch", mock);
    await fetchBcbTargets();
    await fetchBcbTargets();
    expect(mock.mock.calls[0][0]).not.toBe(mock.mock.calls[1][0]);
  });
  it("bloqueia se o serviço estiver indisponível ou a resposta for excessiva", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("falha de rede")));
    await expect(fetchBcbTargets()).rejects.toThrow(/Não foi possível consultar/);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x".repeat(2 * 1024 * 1024 + 1))));
    await expect(fetchBcbTargets()).rejects.toThrow(/limite de leitura/);
  });
  it("exige dados na data de referência, não em dias que não determinam a taxa", () => {
    const data: ParsedDataset = { fileName: "x", sheetName: "x", headerRow: 1, dateColumn: 0, columns: ["Data", "IPCA-E"], records: [{ month: "2017-09", rowNumber: 1, values: { "IPCA-E": 0 } }], warnings: [] };
    const selicTarget = { fileName: "BCB", periods: [{ from: "2017-09-01", to: "2017-09-06", annualPercent: 9.25 }, { from: "2017-09-08", to: "2017-09-30", annualPercent: 8.25 }] };
    const common = { nature: "servidores" as const, endDate: "2017-09-30", dataset: data, series: { "ipca-e": { column: "IPCA-E", representation: "monthly-percent" as const } }, selicTarget };
    expect(calculateExactInstallment({ ...common, installment: { dueDate: "2017-09-01", amount: 1000 } }).interest).toBeCloseTo(5, 8);
    expect(() => calculateExactInstallment({ ...common, installment: { dueDate: "2017-09-07", amount: 1000 } })).toThrow(/Falta meta SELIC/);
  });
});
