import { describe, expect, it } from "vitest";
import { describeGpuFailure, modelGpuProblem } from "./gpuSupport";

describe("disponibilidade da microIA", () => {
  it("informa quando falta adaptador ou suporte a shader-f16", () => {
    expect(modelGpuProblem(null)).toMatch(/adaptador/);
    expect(modelGpuProblem({ features: new Set<string>() })).toMatch(/shader-f16/);
    expect(modelGpuProblem({ features: new Set(["shader-f16"]) })).toBeUndefined();
  });
  it("transforma erro gráfico em orientação compreensível", () => {
    expect(describeGpuFailure(new Error("Invalid ShaderModule"))).toMatch(/não conseguiu executar o modelo/);
    expect(describeGpuFailure(new Error("A integridade falhou"))).toBe("A integridade falhou");
  });
});
