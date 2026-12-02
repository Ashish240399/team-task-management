// @vitest-environment node
import { describe, expect, it } from "vitest";
import { apiFailureEventSchema, BODY_MAX_DEPTH, canViewApiFailures, isWithinIntakeWindow, OPEN_TTL_MS, MAX_FUTURE_SKEW_MS } from "./api-failures";

/** The producer guide's sample event (docs/api-error-reporting.md §2). */
const guideExample = () => ({
  eventId: "b516a4d4-27f2-4da2-9dfb-981df40bc125",
  requestId: "req_7dd95f",
  occurredAt: "2026-12-02T10:40:12.345Z",
  durationMs: 184,
  request: { method: "POST", route: "/api/orders/:id/confirm", body: { mode: "standard" } },
  response: { statusCode: 502, body: { code: "UPSTREAM_UNAVAILABLE" } },
});
type Example = ReturnType<typeof guideExample>;
const parse = (edit: (e: Example & Record<string, unknown>) => void = () => {}) => {
  const event = guideExample() as Example & Record<string, unknown>;
  edit(event);
  return apiFailureEventSchema.safeParse(JSON.parse(JSON.stringify(event)));
};
const valid = (edit?: Parameters<typeof parse>[0]) => expect(parse(edit).success).toBe(true);
const invalid = (edit: Parameters<typeof parse>[0]) => expect(parse(edit).success).toBe(false);

describe("apiFailureEventSchema", () => {
  it("accepts the producer guide's example unchanged", () => {
    const result = parse();
    expect(result.success).toBe(true);
    expect(result.data).toEqual(guideExample());
  });

  it("accepts status codes 400 through 599 and rejects 399 and 600", () => {
    valid((e) => { e.response.statusCode = 400; });
    valid((e) => { e.response.statusCode = 599; });
    invalid((e) => { e.response.statusCode = 399; });
    invalid((e) => { e.response.statusCode = 600; });
    invalid((e) => { e.response.statusCode = 404.5; });
    invalid((e) => { (e.response as Record<string, unknown>).statusCode = "404"; });
  });

  it("keeps an omitted body distinct from an explicit null body", () => {
    const omitted = parse((e) => { delete (e.request as Partial<Example["request"]>).body; });
    const explicit = parse((e) => { (e.response as Record<string, unknown>).body = null; });
    expect(omitted.success && explicit.success).toBe(true);
    expect("body" in omitted.data!.request).toBe(false);
    expect(explicit.data!.response.body).toBeNull();
    expect("body" in explicit.data!.response).toBe(true);
  });

  it("accepts arrays and nested JSON values as bodies but rejects scalar bodies", () => {
    valid((e) => { (e.request as Record<string, unknown>).body = [{ sku: "A1", qty: 2 }, null, [true, 1.5, "x"]]; });
    invalid((e) => { (e.request as Record<string, unknown>).body = "text"; });
    invalid((e) => { (e.response as Record<string, unknown>).body = 42; });
    invalid((e) => { (e.response as Record<string, unknown>).body = true; });
  });

  it("requires occurredAt as a real UTC instant with millisecond precision", () => {
    for (const occurredAt of ["2026-12-02T10:40:12Z", "2026-12-02T10:40:12.345+00:00", "2026-12-02 10:40:12.345Z", "2026-02-30T10:40:12.345Z", "2026-12-02T24:00:00.000Z", "1733136012345", ""]) {
      invalid((e) => { e.occurredAt = occurredAt; });
    }
  });

  it("requires a UUID v4 eventId and normalizes it to lowercase", () => {
    invalid((e) => { e.eventId = "b516a4d4-27f2-1da2-9dfb-981df40bc125"; });
    invalid((e) => { e.eventId = "not-a-uuid"; });
    const upper = parse((e) => { e.eventId = "B516A4D4-27F2-4DA2-9DFB-981DF40BC125"; });
    expect(upper.data?.eventId).toBe("b516a4d4-27f2-4da2-9dfb-981df40bc125");
  });

  it("validates optional requestId characters and length", () => {
    valid((e) => { delete (e as Partial<Example>).requestId; });
    valid((e) => { e.requestId = "a".repeat(128); });
    valid((e) => { e.requestId = "trace.01:span_02-x"; });
    invalid((e) => { e.requestId = ""; });
    invalid((e) => { e.requestId = "a".repeat(129); });
    invalid((e) => { e.requestId = "req 1"; });
    invalid((e) => { e.requestId = "req/1"; });
  });

  it("requires a nonnegative safe integer duration", () => {
    valid((e) => { e.durationMs = 0; });
    invalid((e) => { e.durationMs = -1; });
    invalid((e) => { e.durationMs = 1.5; });
    invalid((e) => { e.durationMs = Number.MAX_SAFE_INTEGER + 1; });
  });

  it("requires an uppercase ASCII-letter HTTP method of 1 to 16 characters", () => {
    valid((e) => { e.request.method = "PROPFIND"; });
    invalid((e) => { e.request.method = "post"; });
    invalid((e) => { e.request.method = ""; });
    invalid((e) => { e.request.method = "A".repeat(17); });
    invalid((e) => { e.request.method = "GET "; });
  });

  it("accepts normalized routes and rejects hosts, query strings, fragments, spaces, backslashes and control characters", () => {
    valid((e) => { e.request.route = "/"; });
    valid((e) => { e.request.route = "/unmatched"; });
    valid((e) => { e.request.route = "/" + "a".repeat(255); });
    for (const route of ["", "api/orders", "//evil.test/x", "https://evil.test/x", "/orders?id=1", "/orders#top", "/orders/ 1", "/orders\\1", "/orders\n", "/orders\u0000", "/café", "/" + "a".repeat(256)]) {
      invalid((e) => { e.request.route = route; });
    }
  });

  it("rejects unknown fields in every envelope object", () => {
    invalid((e) => { e.projectId = "507f1f77bcf86cd799439011"; });
    invalid((e) => { e.environment = "production"; });
    invalid((e) => { (e.request as Record<string, unknown>).headers = {}; });
    invalid((e) => { (e.response as Record<string, unknown>).headers = {}; });
  });

  it("rejects nested keys that name credentials or payment data after normalizing case and punctuation", () => {
    for (const key of ["Authorization", "cookie", "Set-Cookie", "password", "passwd", "token", "access_token", "refreshToken", "API-Key", "client_secret", "secret", "card_number", "CVV"]) {
      invalid((e) => { (e.request as Record<string, unknown>).body = { outer: [{ [key]: "x" }] }; });
    }
    valid((e) => { (e.request as Record<string, unknown>).body = { tokenType: "bearer", passwordPolicy: "strong" }; });
  });

  it("rejects persistence-reserved keys anywhere in a body", () => {
    for (const body of ['{"__proto__":{"x":1}}', '{"a":{"constructor":1}}', '[{"prototype":1}]', '{"$where":"1"}', '{"a":[{"b.c":1}]}', '{"a\\u0000b":1}', '{"x":[{"_bsontype":"Code","code":"x"}]}']) {
      const event = guideExample() as Record<string, unknown> & Example;
      const json = JSON.stringify(event).replace('{"mode":"standard"}', body);
      expect(apiFailureEventSchema.safeParse(JSON.parse(json)).success, body).toBe(false);
    }
  });

  it("validates deeply nested bodies without overflowing the stack", () => {
    const depth = 20_000;
    const json = JSON.stringify(guideExample()).replace('{"mode":"standard"}', "[".repeat(depth) + "]".repeat(depth));
    expect(() => apiFailureEventSchema.safeParse(JSON.parse(json))).not.toThrow();
    const secret = JSON.stringify(guideExample()).replace('{"mode":"standard"}', "[".repeat(depth) + '{"token":1}' + "]".repeat(depth));
    expect(apiFailureEventSchema.safeParse(JSON.parse(secret)).success).toBe(false);
  });
});

describe("isWithinIntakeWindow", () => {
  const now = new Date("2026-12-16T10:00:00.000Z");
  it("accepts events younger than 14 days and up to 5 minutes ahead", () => {
    expect(isWithinIntakeWindow(new Date(now.getTime() - OPEN_TTL_MS + 1), now)).toBe(true);
    expect(isWithinIntakeWindow(now, now)).toBe(true);
    expect(isWithinIntakeWindow(new Date(now.getTime() + MAX_FUTURE_SKEW_MS), now)).toBe(true);
  });
  it("rejects events at least 14 days old or more than 5 minutes ahead", () => {
    expect(OPEN_TTL_MS).toBe(14 * 24 * 60 * 60 * 1000);
    expect(MAX_FUTURE_SKEW_MS).toBe(5 * 60 * 1000);
    expect(isWithinIntakeWindow(new Date(now.getTime() - OPEN_TTL_MS), now)).toBe(false);
    expect(isWithinIntakeWindow(new Date(now.getTime() + MAX_FUTURE_SKEW_MS + 1), now)).toBe(false);
  });
});

describe("canViewApiFailures", () => {
  const members = ["dev", "qa-dev"];
  it("allows admins on any project and developers assigned to the project", () => {
    expect(canViewApiFailures({ id: "boss", roles: ["admin"] }, [])).toBe(true);
    expect(canViewApiFailures({ id: "dev", roles: ["member"] }, members)).toBe(true);
    expect(canViewApiFailures({ id: "qa-dev", roles: ["member", "qa"] }, members)).toBe(true);
  });
  it("denies developers outside the project, QA-only users and Product Managers", () => {
    expect(canViewApiFailures({ id: "other", roles: ["member"] }, members)).toBe(false);
    expect(canViewApiFailures({ id: "dev", roles: ["qa"] }, members)).toBe(false);
    expect(canViewApiFailures({ id: "dev", roles: ["product_manager"] }, members)).toBe(false);
    expect(canViewApiFailures({ id: "dev", roles: ["product_manager", "admin"] }, members)).toBe(false);
  });
});

describe("body nesting depth", () => {
  const nested = (depth: number) => JSON.parse("[".repeat(depth) + "]".repeat(depth));
  const withBody = (body: unknown) => apiFailureEventSchema.safeParse({ ...JSON.parse(JSON.stringify({
    eventId: "b516a4d4-27f2-4da2-9dfb-981df40bc125", occurredAt: "2026-12-02T10:40:12.345Z", durationMs: 1,
    request: { method: "GET", route: "/x" }, response: { statusCode: 500 },
  })), request: { method: "GET", route: "/x", body } });
  it("accepts bodies nested up to BODY_MAX_DEPTH levels and rejects deeper ones", () => {
    expect(BODY_MAX_DEPTH).toBe(64);
    expect(withBody(nested(BODY_MAX_DEPTH)).success).toBe(true);
    expect(withBody(nested(BODY_MAX_DEPTH + 1)).success).toBe(false);
    expect(withBody({ a: { b: nested(BODY_MAX_DEPTH - 2) } }).success).toBe(true);
    expect(withBody({ a: { b: nested(BODY_MAX_DEPTH - 1) } }).success).toBe(false);
  });
});

describe("text and number edge cases", () => {
  const base = () => ({ eventId: "b516a4d4-27f2-4da2-9dfb-981df40bc125", occurredAt: "2026-12-02T10:40:12.345Z", durationMs: 1, request: { method: "GET", route: "/x" }, response: { statusCode: 500 } });
  it("rejects lone UTF-16 surrogates in body values and keys instead of storing a replacement character", () => {
    for (const json of ['{"note":"\\ud800"}', '{"note":"a\\udc00b"}', '[["\\udbff"]]', '{"\\ud800":1}']) {
      expect(apiFailureEventSchema.safeParse({ ...base(), request: { method: "GET", route: "/x", body: JSON.parse(json) } }).success, json).toBe(false);
    }
    expect(apiFailureEventSchema.safeParse({ ...base(), request: { method: "GET", route: "/x", body: JSON.parse('{"emoji":"\\ud83d\\ude00"}') } }).success).toBe(true);
  });
  it("stores a negative-zero duration as 0", () => {
    const parsed = apiFailureEventSchema.parse({ ...base(), durationMs: -0 });
    expect(Object.is(parsed.durationMs, 0)).toBe(true);
  });
});
