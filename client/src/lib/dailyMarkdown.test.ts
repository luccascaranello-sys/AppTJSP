import { describe, expect, it } from "vitest";
import { parseDailyMarkdown } from "./dailyMarkdown";

describe("tabela diária Markdown", () => {
  it("lê datas exatas e converte percentuais diários em fatores", () => {
    const parsed = parseDailyMarkdown("| Data | SELIC percentual diário (%) | IPCA-E fator diário |\n|---|---:|---:|\n| 01/01/2022 | 0,10 | 1,001 |\n| 2022-01-02 | 0,20 | 1,002 |");
    expect(parsed.selic?.["2022-01-01"]).toBeCloseTo(1.001, 12);
    expect(parsed["ipca-e"]?.["2022-01-02"]).toBeCloseTo(1.002, 12);
  });
  it("recusa cabeçalho ambíguo, data duplicada e data inválida", () => {
    expect(() => parseDailyMarkdown("| Data | SELIC |\n|---|---|\n| 2022-01-01 | 1 | ")).toThrow(/frequência diária/);
    expect(() => parseDailyMarkdown("| Data | SELIC fator diário |\n|---|---|\n| 2022-01-01 | 1 |\n| 2022-01-01 | 1 |")).toThrow(/duplicada/);
    expect(() => parseDailyMarkdown("| Data | SELIC fator diário |\n|---|---|\n| 2022-02-30 | 1 |")).toThrow(/Data diária inválida/);
  });
});
