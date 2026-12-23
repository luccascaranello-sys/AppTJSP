import { describe, expect, it } from "vitest";
import { safeCsvLabel } from "./exportSafety";

describe("neutralização de texto na memória CSV", () => {
  it("prefixa marcadores de fórmula inclusive quando precedidos por espaços ou controles", () => {
    for (const prefix of ["=", "+", "-", "@", " =", "\t=", "\r=", "\n=", "\u0000="]) {
      expect(safeCsvLabel(`${prefix}SOMA(1;1)`)).toBe(`'${prefix}SOMA(1;1)`);
    }
  });

  it("preserva rótulos sem marcador de fórmula", () => {
    expect(safeCsvLabel("Índice TJSP" )).toBe("Índice TJSP");
    expect(safeCsvLabel("Correção 01/2024")).toBe("Correção 01/2024");
  });
});
