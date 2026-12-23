import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchLocalModel,
  isAllowedLocalOrigin,
  isLoopbackAddress,
  parseNetstatListenerPid,
  selectPages,
  validateGeneratedText,
  validatePayload,
  verifyCorpusIntegrity,
} from "./legalAi";

const ORIGINAL_MODEL_URL = process.env.LOCAL_LLM_BASE_URL;
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  if (ORIGINAL_MODEL_URL === undefined) delete process.env.LOCAL_LLM_BASE_URL;
  else process.env.LOCAL_LLM_BASE_URL = ORIGINAL_MODEL_URL;
});

const validRequest = {
  nature: "geral",
  coverageStart: "2021-12-01",
  coverageEnd: "2025-10-31",
  originalAmount: 1000,
  correctedPrincipal: 1200,
  interestTotal: 100,
  chargesTotal: 0,
  total: 1300,
  policyLabel: "Competências mensais completas",
  roundingLabel: "Precisão integral",
};
const corpus = {
  version: 1,
  source: "Fundamentação jurídica",
  sourceFile: "knowledge/source/fundamentacao-juridica-app.pdf",
  sourceSha256: "hash",
  pages: [
    { id: "p1", page: 1, title: "Página 1", text: "Regime até 12/2021." },
    { id: "p2", page: 2, title: "Página 2", text: "Regime desde 10/2025." },
  ],
};

describe("microIA jurídica local — validação e recuperação", () => {
  it("aceita somente endereços loopback", () => {
    expect(isLoopbackAddress("127.0.0.1")).toBe(true);
    expect(isLoopbackAddress("::1")).toBe(true);
    expect(isLoopbackAddress("::ffff:127.0.0.1")).toBe(true);
    expect(isLoopbackAddress("192.168.0.10")).toBe(false);
    expect(isLoopbackAddress("example.com")).toBe(false);
  });

  it("identifica o PID do listener exato sem confundir conexões estabelecidas", () => {
    const output = [
      "Proto  Local Address          Foreign Address        State           PID",
      "TCP    127.0.0.1:8081         0.0.0.0:0              LISTENING       4321",
      "TCP    127.0.0.1:8081         127.0.0.1:51000        ESTABLISHED     9876",
      "TCP    127.0.0.1:8082         0.0.0.0:0              LISTENING       5555",
    ].join("\n");
    expect(parseNetstatListenerPid(output, 8081)).toBe(4321);
    expect(parseNetstatListenerPid(output, 8083)).toBeNull();
  });

  it("aceita origem do app desktop local e recusa origens externas", () => {
    expect(isAllowedLocalOrigin(undefined)).toBe(true);
    expect(isAllowedLocalOrigin("calculatjsp://app")).toBe(true);
    expect(isAllowedLocalOrigin("http://127.0.0.1:3000")).toBe(true);
    expect(isAllowedLocalOrigin("https://example.com")).toBe(false);
    expect(isAllowedLocalOrigin("calculatjsp://other")).toBe(false);
  });

  it("rejeita payload com datas impossíveis, natureza desconhecida ou valores não finitos", () => {
    expect(validatePayload(validRequest)).not.toBeNull();
    expect(validatePayload({ ...validRequest, coverageStart: "2025-02-31" })).toBeNull();
    expect(validatePayload({ ...validRequest, nature: "inventada" })).toBeNull();
    expect(validatePayload({ ...validRequest, total: Number.NaN })).toBeNull();
    expect(validatePayload({ ...validRequest, instruction: "x".repeat(1201) })).toBeNull();
  });

  it("recupera as páginas pertinentes aos marcos temporais cobertos", () => {
    const request = validatePayload(validRequest)!;
    expect(selectPages(corpus, request).map((page) => page.page)).toEqual([1, 2]);
    const pre2022 = validatePayload({ ...validRequest, coverageStart: "2019-01-01", coverageEnd: "2021-12-31" })!;
    expect(selectPages(corpus, pre2022).map((page) => page.page)).toEqual([1]);
    const middlePeriod = validatePayload({ ...validRequest, coverageStart: "2022-01-01", coverageEnd: "2024-12-31" })!;
    expect(selectPages(corpus, middlePeriod).map((page) => page.page)).toEqual([1, 2]);
    const post2025 = validatePayload({ ...validRequest, coverageStart: "2025-10-01", coverageEnd: "2026-01-31" })!;
    expect(selectPages(corpus, post2025).map((page) => page.page)).toEqual([2]);
    const december2021 = validatePayload({ ...validRequest, coverageStart: "2021-12-01", coverageEnd: "2021-12-31" })!;
    expect(selectPages(corpus, december2021).map((page) => page.page)).toEqual([1]);
    const january2022 = validatePayload({ ...validRequest, coverageStart: "2022-01-01", coverageEnd: "2022-01-31" })!;
    expect(selectPages(corpus, january2022).map((page) => page.page)).toEqual([1, 2]);
    const september2025 = validatePayload({ ...validRequest, coverageStart: "2025-09-01", coverageEnd: "2025-09-30" })!;
    expect(selectPages(corpus, september2025).map((page) => page.page)).toEqual([1, 2]);
    const october2025 = validatePayload({ ...validRequest, coverageStart: "2025-10-01", coverageEnd: "2025-10-31" })!;
    expect(selectPages(corpus, october2025).map((page) => page.page)).toEqual([2]);
  });

  it("exige citação de página recuperada e rejeita referência externa", () => {
    expect(validateGeneratedText("Fundamento. [[FUNDAMENTACAO p.1]]", [corpus.pages[0]])).toContain("p.1");
    expect(() => validateGeneratedText("Texto sem fonte.", [corpus.pages[0]])).toThrow(/citações válidas/);
    expect(() => validateGeneratedText("Texto. [[FUNDAMENTACAO p.2]]", [corpus.pages[0]])).toThrow(/citações válidas/);
    expect(() => validateGeneratedText("Texto com Tema 999. [[FUNDAMENTACAO p.1]]", [corpus.pages[0]])).toThrow(/referência jurídica não localizada/);
  });

  it("compara referências jurisprudenciais completas, sem aceitar prefixos", () => {
    const sourcePage = { ...corpus.pages[0], text: "Tema 810 do STF e RE 870947." };
    expect(validateGeneratedText("Tema 810 e RE 870947. [[FUNDAMENTACAO p.1]]", [sourcePage])).toContain("Tema 810");
    expect(() => validateGeneratedText("Tema 81. [[FUNDAMENTACAO p.1]]", [sourcePage])).toThrow(/não localizada exatamente/);
    expect(() => validateGeneratedText("RE 87094. [[FUNDAMENTACAO p.1]]", [sourcePage])).toThrow(/não localizada exatamente/);
    const constitutionalPage = { ...corpus.pages[1], text: "EC 113/2021 e Súmula 123." };
    expect(() => validateGeneratedText("EC 113/202. [[FUNDAMENTACAO p.2]]", [constitutionalPage])).toThrow(/não localizada exatamente/);
    expect(() => validateGeneratedText("Súmula 12. [[FUNDAMENTACAO p.2]]", [constitutionalPage])).toThrow(/não localizada exatamente/);
  });

  it("confirma os hashes aprovados do PDF e do corpus e rejeita alterações", async () => {
    const corpusBytes = await readFile("knowledge/legal-corpus.json");
    const pdfBytes = await readFile("knowledge/source/fundamentacao-juridica-app.pdf");
    expect(verifyCorpusIntegrity(corpusBytes, pdfBytes).pages).toHaveLength(2);
    expect(() => verifyCorpusIntegrity(Buffer.concat([corpusBytes, Buffer.from(" ")]), pdfBytes)).toThrow(/integridade do corpus/);
    const alteredPdf = Buffer.from(pdfBytes);
    alteredPdf[alteredPdf.length - 1] ^= 1;
    expect(() => verifyCorpusIntegrity(corpusBytes, alteredPdf)).toThrow(/integridade do PDF/);
  });

  it("envia chave do serviço local e bloqueia redirecionamentos", async () => {
    vi.stubEnv("LOCAL_LLM_BASE_URL", "http://127.0.0.1:8081");
    vi.stubEnv("LOCAL_LLM_API_KEY", "secret-local-key");
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.redirect).toBe("error");
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer secret-local-key");
      throw new TypeError("redirect mode error");
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchLocalModel("/health")).rejects.toThrow(/redirect mode error/);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const redirectedResponse = new Response("{}", { status: 200 });
    Object.defineProperty(redirectedResponse, "url", { value: "http://example.com/health" });
    vi.stubGlobal("fetch", vi.fn(async () => redirectedResponse));
    await expect(fetchLocalModel("/health")).rejects.toThrow(/alterar o destino/);
  });

  it("recusa endpoint configurado fora de loopback ou com caminho adicional", async () => {
    vi.stubEnv("LOCAL_LLM_BASE_URL", "https://example.com");
    await expect(fetchLocalModel("/health")).rejects.toThrow(/exclusivamente um servidor HTTP local/);
    vi.stubEnv("LOCAL_LLM_BASE_URL", "http://127.0.0.1:8081/proxy");
    await expect(fetchLocalModel("/health")).rejects.toThrow(/sem caminhos ou parâmetros adicionais/);
    vi.stubEnv("LOCAL_LLM_BASE_URL", "http://localhost:8081");
    await expect(fetchLocalModel("/health")).rejects.toThrow(/exclusivamente um servidor HTTP local/);
  });
});
