// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { isSameOriginRequest } from "./same-origin";

const request = (url: string, headers: Record<string, string>) => new Request(url, { method: "PATCH", headers });

describe("isSameOriginRequest", () => {
  it("accepts an Origin that matches the request URL", () => {
    expect(isSameOriginRequest(request("https://teamtrack.test/api/x", { origin: "https://teamtrack.test" }))).toBe(true);
  });

  it("uses the Host header when Next builds an internal localhost URL", () => {
    expect(isSameOriginRequest(request("http://localhost:3000/api/x", { host: "teamtrack.test:3000", origin: "http://teamtrack.test:3000" }))).toBe(true);
    expect(isSameOriginRequest(request("http://localhost:3000/api/x", { host: "teamtrack.test:3000", origin: "http://localhost:3000" }))).toBe(false);
  });

  it("rejects a request without an Origin header", () => {
    expect(isSameOriginRequest(request("https://teamtrack.test/api/x", {}))).toBe(false);
  });

  it("rejects a different host, port or scheme", () => {
    expect(isSameOriginRequest(request("https://teamtrack.test/api/x", { origin: "https://evil.test" }))).toBe(false);
    expect(isSameOriginRequest(request("https://teamtrack.test/api/x", { origin: "https://teamtrack.test:8443" }))).toBe(false);
    expect(isSameOriginRequest(request("https://teamtrack.test/api/x", { origin: "http://teamtrack.test" }))).toBe(false);
  });

  it("rejects the literal null Origin sent by sandboxed or opaque contexts", () => {
    expect(isSameOriginRequest(request("https://teamtrack.test/api/x", { origin: "null" }))).toBe(false);
  });

  it("rejects a browser-declared cross-site fetch even when Origin matches", () => {
    expect(isSameOriginRequest(request("https://teamtrack.test/api/x", { origin: "https://teamtrack.test", "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(isSameOriginRequest(request("https://teamtrack.test/api/x", { origin: "https://teamtrack.test", "sec-fetch-site": "same-origin" }))).toBe(true);
  });
});
