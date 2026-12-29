export interface ComputeAdapter { features: { has(feature: string): boolean } }

/** O modelo incorporado utiliza operações em ponto flutuante de 16 bits. */
export function modelGpuProblem(adapter: ComputeAdapter | null): string | undefined {
  if (!adapter) return "Não foi possível obter um adaptador WebGPU neste dispositivo.";
  if (!adapter.features?.has("shader-f16")) return "O dispositivo não oferece shader-f16, recurso WebGPU necessário para este modelo. O cálculo e o memorial continuam disponíveis.";
  return undefined;
}

export function describeGpuFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : "Não foi possível gerar o texto jurídico.";
  if (/shader.?module|shader compilation|compilation info|compute pipeline|gpu validation/i.test(message)) return "O navegador não conseguiu executar o modelo na GPU deste dispositivo. Verifique o suporte WebGPU e o driver gráfico; o cálculo e o memorial continuam disponíveis.";
  return message;
}
