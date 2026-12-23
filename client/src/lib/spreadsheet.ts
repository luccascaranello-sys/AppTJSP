/** Formats a YYYY-MM competence for the calculator's Brazilian Portuguese UI. */
export function monthLabel(month: string): string {
  const [year, monthNumber] = month.split("-");
  return `${monthNumber}/${year}`;
}
