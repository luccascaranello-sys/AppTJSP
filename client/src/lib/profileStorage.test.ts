import { describe, expect, it } from "vitest";
import { makeBlankProfiles } from "./natureRules";
import { restoreProfiles } from "./profileStorage";

describe("restauração segura dos perfis locais", () => {
  it("preserva uma configuração válida sem aceitar chaves externas ao modelo", () => {
    const defaults = makeBlankProfiles();
    const saved = { ...defaults.geral, monthPolicy: "full-months-only" as const, unexpected: "ignored" };
    const restored = restoreProfiles(JSON.stringify({ geral: saved }), defaults);
    expect(restored.geral.monthPolicy).toBe("full-months-only");
    expect("unexpected" in restored.geral).toBe(false);
  });

  it("usa regras vazias seguras diante de JSON inválido ou estruturas aninhadas corrompidas", () => {
    const defaults = makeBlankProfiles();
    expect(restoreProfiles("not-json", defaults)).toEqual(defaults);
    expect(restoreProfiles("null", defaults)).toEqual(defaults);

    const malformed = { ...defaults.geral, segments: [{}] };
    expect(restoreProfiles(JSON.stringify({ geral: malformed }), defaults).geral).toEqual(defaults.geral);
  });
});
