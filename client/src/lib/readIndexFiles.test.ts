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
  it("combina célula vazia de uma tabela com valor da outra, em ambas as ordens", async () => {
    const empty = md("vazia.md", "| Competência | IPCA mensal (%) |\n|---|---|\n| 2022-01 |  |");
    for (const files of [[empty, monthly], [monthly, empty]]) {
      const result = await readIndexFiles(files);
      expect(result.monthly?.records[0].values["IPCA — variação mensal (%)"]).toBe(0.5);
    }
  });
  it("rejeita dois valores mensais diferentes para a mesma competência", async () => {
    const conflict = md("outro.md", "| Competência | IPCA mensal (%) |\n|---|---|\n| 2022-01 | 0,7 |");
    await expect(readIndexFiles([monthly, conflict])).rejects.toThrow(/conflitantes/);
  });
});
