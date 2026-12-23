import { beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_NAME, OAUTH_STATE_COOKIE, ONE_YEAR_MS, encodeOAuthState } from "@shared/const";

vi.mock("../db", () => ({ upsertUser: vi.fn() }));
vi.mock("./sdk", () => ({
  sdk: {
    exchangeCodeForToken: vi.fn(),
    getUserInfo: vi.fn(),
    createSessionToken: vi.fn(),
  },
}));

import * as db from "../db";
import { registerOAuthRoutes } from "./oauth";
import { sdk } from "./sdk";

type Callback = (request: unknown, response: unknown) => Promise<void>;

function callbackHandler(): Callback {
  let handler: Callback | undefined;
  registerOAuthRoutes({
    get: (_path: string, route: Callback) => { handler = route; },
  } as never);
  if (!handler) throw new Error("OAuth callback was not registered");
  return handler;
}

function mockResponse() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    clearCookie: vi.fn().mockReturnThis(),
    cookie: vi.fn().mockReturnThis(),
    redirect: vi.fn().mockReturnThis(),
  };
}

function validRequest() {
  const state = encodeOAuthState({ redirectUri: "https://app.example/callback", nonce: "test-nonce" });
  return {
    state,
    request: {
      query: { code: "test-code", state },
      headers: { cookie: `${OAUTH_STATE_COOKIE}=test-nonce` },
      protocol: "https",
    },
  };
}

describe("OAuth callback local integration", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects a callback missing its authorization code or state", async () => {
    const response = mockResponse();
    await callbackHandler()({ query: {}, headers: {} }, response);
    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith({ error: "code and state are required" });
    expect(sdk.exchangeCodeForToken).not.toHaveBeenCalled();
  });

  it("rejects a state nonce that does not match the browser cookie", async () => {
    const { request } = validRequest();
    const response = mockResponse();
    await callbackHandler()({ ...request, headers: { cookie: "" } }, response);
    expect(response.status).toHaveBeenCalledWith(403);
    expect(response.json).toHaveBeenCalledWith({ error: "invalid oauth state" });
    expect(sdk.exchangeCodeForToken).not.toHaveBeenCalled();
  });

  it("exchanges the code, stores the user, issues a secure session, and redirects", async () => {
    const { request, state } = validRequest();
    const response = mockResponse();
    vi.mocked(sdk.exchangeCodeForToken).mockResolvedValue({
      accessToken: "test-access-token", tokenType: "Bearer", expiresIn: 3600, scope: "openid", idToken: "test-id-token",
    });
    vi.mocked(sdk.getUserInfo).mockResolvedValue({
      openId: "test-user", projectId: "test-project", name: "Test User", email: "test@example.invalid",
    });
    vi.mocked(sdk.createSessionToken).mockResolvedValue("test-session-token");

    await callbackHandler()(request, response);

    expect(sdk.exchangeCodeForToken).toHaveBeenCalledWith("test-code", state);
    expect(sdk.getUserInfo).toHaveBeenCalledWith("test-access-token");
    expect(db.upsertUser).toHaveBeenCalledWith(expect.objectContaining({
      openId: "test-user", name: "Test User", email: "test@example.invalid",
    }));
    expect(response.clearCookie).toHaveBeenCalledWith(OAUTH_STATE_COOKIE, expect.objectContaining({ secure: true }));
    expect(response.cookie).toHaveBeenCalledWith(COOKIE_NAME, "test-session-token", expect.objectContaining({
      httpOnly: true, secure: true, sameSite: "none", maxAge: ONE_YEAR_MS,
    }));
    expect(response.redirect).toHaveBeenCalledWith(302, "/");
  });

  it("returns a generic server error when the provider exchange fails", async () => {
    const { request } = validRequest();
    const response = mockResponse();
    vi.mocked(sdk.exchangeCodeForToken).mockRejectedValue(new Error("provider detail must not leak"));

    await callbackHandler()(request, response);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({ error: "OAuth callback failed" });
  });
});
