/** Fator mensal distribuído de forma composta pelos dias cobertos. */
export function prorateMonthlyFactor(factor: number, days: number, daysInMonth: number): number {
  if (!Number.isFinite(factor) || factor <= 0 || !Number.isInteger(days) || !Number.isInteger(daysInMonth) || daysInMonth < 28 || daysInMonth > 31 || days < 0 || days > daysInMonth) {
    throw new Error("Fator ou quantidade de dias inválidos.");
  }
  return factor ** (days / daysInMonth);
}

/** Taxa simples mensal distribuída pelos dias cobertos. */
export function prorateSimpleMonthlyRate(rate: number, days: number, daysInMonth: number): number {
  if (!Number.isFinite(rate) || !Number.isInteger(days) || !Number.isInteger(daysInMonth) || daysInMonth < 28 || daysInMonth > 31 || days < 0 || days > daysInMonth) {
    throw new Error("Taxa ou quantidade de dias inválidos.");
  }
  return rate * days / daysInMonth;
}

/** Taxa Legal acordada, com piso zero. Os argumentos são fatores positivos. */
export function legalRate(selicFactor: number, priorIpca15Factor: number): number {
  if (!Number.isFinite(selicFactor) || selicFactor <= 0 || !Number.isFinite(priorIpca15Factor) || priorIpca15Factor <= 0) {
    throw new Error("Os fatores SELIC e IPCA-15 precisam ser positivos e finitos.");
  }
  return Math.max(selicFactor / priorIpca15Factor - 1, 0);
}
