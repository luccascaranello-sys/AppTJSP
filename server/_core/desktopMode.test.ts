import { afterEach, describe, expect, it, vi } from "vitest";
import { createContext } from "./context";
import { isDesktopMode, shouldLoadDotenv, shouldRegisterCloudIntegrations } from "./desktopMode";
import { publicPlatformConfig, publicPlatformScript } from "./publicConfig";
import { applySecurityHeaders } from "./securityHeaders";

describe("desktop distribution boundaries", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("treats CALCULATJSP_DESKTOP=1 as the local offline package", () => {
    expect(isDesktopMode({})).toBe(false);
    expect(shouldLoadDotenv({})).toBe(true);
    expect(shouldRegisterCloudIntegrations({})).toBe(true);
    vi.stubEnv("CALCULATJSP_DESKTOP", "1");
    expect(isDesktopMode()).toBe(true);
    expect(shouldLoadDotenv()).toBe(false);
    expect(shouldRegisterCloudIntegrations()).toBe(false);
  });

  it("does not publish Manus portal values in the desktop package", () => {
    const env = {
      CALCULATJSP_DESKTOP: "1",
      MANUS_PROJECT_ID: "project-secret",
      MANUS_OAUTH_PORTAL_URL: "https://oauth.example",
      MANUS_API_URL: "https://api.example",
      MANUS_API_BROWSER_KEY: "browser-secret",
    };
    expect(publicPlatformConfig(env)).toEqual({
      projectId: "",
      oauthPortalUrl: "",
      apiUrl: "",
      apiBrowserKey: "",
    });
    expect(publicPlatformScript(env)).not.toContain("browser-secret");
    expect(publicPlatformScript(env)).not.toContain("oauth.example");
  });

  it("skips HSTS on the local desktop HTTP loopback server", () => {
    vi.stubEnv("CALCULATJSP_DESKTOP", "1");
    vi.stubEnv("NODE_ENV", "production");
    const headers = new Map<string, string>();
    applySecurityHeaders({} as never, { setHeader: (name: string, value: string) => headers.set(name, value) } as never, vi.fn());
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(headers.has("Strict-Transport-Security")).toBe(false);
  });

  it("does not authenticate Manus sessions in desktop mode", async () => {
    vi.stubEnv("CALCULATJSP_DESKTOP", "1");
    const context = await createContext({
      req: { headers: { cookie: "anything=1" } },
      res: {},
    } as never);
    expect(context.user).toBeNull();
  });
});
