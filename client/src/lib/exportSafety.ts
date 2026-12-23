const FORMULA_PREFIX = /^[\u0000-\u0020\u007f\uFEFF]*[=+\-@]/u;

export function safeCsvLabel(value: string): string {
  return FORMULA_PREFIX.test(value) ? `'${value}` : value;
}
