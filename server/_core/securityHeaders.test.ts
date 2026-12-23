import { afterEach, describe, expect, it, vi } from "vitest";
import { applySecurityHeaders } from "./securityHeaders";

describe("security response headers", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    vi.restoreAllMocks();
  });

  function responseRecorder() {
    const headers = new Map<string, string>();
    return {
      headers,
      setHeader: (name: string, value: string) => headers.set(name, value),
    };
  }

  it("sets content sniffing and referrer protections in every environment", () => {
    process.env.NODE_ENV = "test";
    const response = responseRecorder();
    const next = vi.fn();
    applySecurityHeaders({} as never, response as never, next);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(next).toHaveBeenCalledOnce();
  });

  it("adds HSTS only in production", () => {
    process.env.NODE_ENV = "production";
    const response = responseRecorder();
    applySecurityHeaders({} as never, response as never, vi.fn());
    expect(response.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
  });
});
