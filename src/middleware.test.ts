// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";
import { createSessionToken } from "@/lib/domain/session-token";
import { sessionExpiry } from "@/lib/domain/session-policy";
import { SESSION_COOKIE } from "@/lib/domain/session-cookie";

const secret = "middleware-test-secret-".repeat(3);
const now = new Date("2026-11-25T08:00:00Z");
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); vi.stubEnv("CREDENTIAL_ENC_KEY", secret); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const request = (path: string, token?: string, action = false) => new NextRequest(`https://teamtrack.example${path}`, { method: action ? "POST" : "GET", headers: { ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}), ...(action ? { "next-action": "an-action-id" } : {}) } });

it("requires a token even for the app-version API and clears an invalid cookie", async () => {
  const response = await middleware(request("/api/app-version"));
  expect(response.status).toBe(401);
  expect(response.headers.get("cache-control")).toMatch(/no-store/);
  expect(response.cookies.get(SESSION_COOKIE)?.value).toBe("");
});
it("redirects protected pages and preserves the requested destination", async () => {
  const response = await middleware(request("/projects?status=active", "legacy-session-key"));
  expect(response.status).toBe(307);
  expect(new URL(response.headers.get("location")!).searchParams.get("next")).toBe("/projects?status=active");
  expect(response.cookies.get(SESSION_COOKIE)?.value).toBe("");
});
it("passes a valid signed session to pages and APIs", async () => {
  const token = await createSessionToken("a".repeat(43), sessionExpiry(false, now), secret);
  expect((await middleware(request("/projects", token))).status).toBe(200);
  expect((await middleware(request("/api/app-version", token))).status).toBe(200);
});
it("rejects a forged or expired token before a protected API executes", async () => {
  const token = await createSessionToken("a".repeat(43), sessionExpiry(false, now), secret);
  expect((await middleware(request("/api/export", token.replace("a".repeat(43), "b".repeat(43))))).status).toBe(401);
  vi.setSystemTime(sessionExpiry(false, now));
  expect((await middleware(request("/api/export", token))).status).toBe(401);
});
it("returns the Next.js action redirect protocol for an old client instead of an invalid HTML action response", async () => {
  const response = await middleware(request("/projects", "legacy-session-key", true));
  expect(response.status).toBe(303);
  expect(response.headers.get("x-action-redirect")).toMatch(/\/login.*;replace$/);
  expect(response.headers.get("location")).toBeNull();
  expect(response.cookies.get(SESSION_COOKIE)?.value).toBe("");
});
it("keeps sign-in available without a token and leaves cron's bearer authentication to its handler", async () => {
  expect((await middleware(request("/login"))).status).toBe(200);
  expect((await middleware(request("/login", undefined, true))).status).toBe(200);
  expect((await middleware(request("/api/cron"))).status).toBe(200);
});
it("lets only POST to the exact API failure ingestion path through without a session", async () => {
  const call = (path: string, method: string) => middleware(new NextRequest(`https://teamtrack.example${path}`, { method }));
  expect((await call("/api/observability/v1/errors", "POST")).status).toBe(200);
  for (const [path, method] of [
    ["/api/observability/v1/errors", "GET"], ["/api/observability/v1/errors", "PUT"], ["/api/observability/v1/errors", "DELETE"],
    ["/api/observability/v1/errors/", "POST"], ["/api/observability/v1/errors/x", "POST"], ["/api/observability/v1/errorsx", "POST"],
    ["/api/observability/v1", "POST"], ["/API/observability/v1/errors", "POST"], ["/api/projects", "POST"],
  ]) expect((await call(path, method)).status, `${method} ${path}`).not.toBe(200);
});
