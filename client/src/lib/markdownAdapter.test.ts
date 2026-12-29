import { describe, expect, it } from "vitest";
import { parseIndexMarkdown } from "./markdownAdapter";
import { identifySeries } from "./seriesIdentification";

describe("leitura de IPCA-15 em Markdown", () => {
  it("preserva IPCA-15 separado de IPCA mensal", () => {
    const dataset = parseIndexMarkdown("| Competência | IPCA mensal (%) | IPCA-15 mensal (%) |\n|---|---:|---:|\n| 2025-08 | 0,25 | 0,35 |", "synthetic.md");
    const ipca = identifySeries(dataset, "ipca");
    const ipca15 = identifySeries(dataset, "ipca-15");
    expect(ipca.column).not.toBe(ipca15.column);
    expect(ipca15.column).toBe("IPCA-15 mensal (%)");
    expect(dataset.records[0].values[ipca15.column!]).toBe(0.35);
  });
});
