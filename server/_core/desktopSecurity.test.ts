import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidDesktopSessionToken, requireDesktopSession } from "./desktopSecurity";

describe("desktop local API boundary", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("compares launch tokens exactly and rejects malformed or missing values", () => {
    const expected = "a".repeat(64);
    expect(isValidDesktopSessionToken(expected, expected)).toBe(true);
    expect(isValidDesktopSessionToken("b".repeat(64), expected)).toBe(false);
    expect(isValidDesktopSessionToken(undefined, expected)).toBe(false);
    expect(isValidDesktopSessionToken("a".repeat(63), expected)).toBe(false);
    expect(isValidDesktopSessionToken(expected, undefined)).toBe(false);
  });

  it("requires the per-launch token only in desktop mode", () => {
    vi.stubEnv("CALCULATJSP_DESKTOP", "1");
    vi.stubEnv("CALCULATJSP_SESSION_TOKEN", "b".repeat(64));
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    requireDesktopSession({ get: () => undefined } as never, res as never, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();

    vi.stubEnv("CALCULATJSP_DESKTOP", "0");
    requireDesktopSession({ get: () => undefined } as never, res as never, next);
    expect(next).toHaveBeenCalledOnce();
  });
});
