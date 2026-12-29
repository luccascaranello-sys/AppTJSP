import { describe, expect, it } from "vitest";
import { readIndexFiles } from "./readIndexFiles";

const md = (name: string, text: string) => new File([text], name, { type: "text/markdown" });
const monthly = md("mensal.md", "| Competência | IPCA mensal (%) |\n|---|---|\n| 2022-01 | 0,5 |");
const daily = (name: string, value: string) => md(name, `| Data | SELIC fator diário |\n|---|---|\n| 2022-01-01 | ${value} |`);

describe("importação automática de tabelas", () => {
  it("identifica arquivos mensais e diários enviados juntos", async () => {
    const result = await readIndexFiles([monthly, daily("diario.md", "1,001")]);
    expect(result.monthly?.records[0].month).toBe("2022-01");
    expect(result.daily.selic?.["2022-01-01"]).toBe(1.001);
    expect(result.dailyFiles).toEqual(["diario.md"]);
  });
  it("rejeita valores diários conflitantes", async () => {
    await expect(readIndexFiles([daily("a.md", "1,001"), daily("b.md", "1,002")])).rejects.toThrow(/conflitantes/);
  });
});
