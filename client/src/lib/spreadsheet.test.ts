import { describe, expect, it } from "vitest";
import { monthLabel } from "./spreadsheet";

describe("formatação de competência", () => {
  it("apresenta ano-mês no padrão brasileiro", () => {
    expect(monthLabel("2024-01")).toBe("01/2024");
    expect(monthLabel("2025-12")).toBe("12/2025");
  });
});
