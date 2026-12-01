import { test } from "node:test";
import assert from "node:assert/strict";
import { runTimerMaintenance } from "./run-timer-maintenance.mjs";

test("calls only the authenticated timer endpoint and returns counters", async () => {
  const result = await runTimerMaintenance("https://teamtrack.example", "test-secret", async (url, options) => {
    assert.equal(String(url), "https://teamtrack.example/api/cron/timers");
    assert.equal(options.headers.Authorization, "Bearer test-secret");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json({ checked: 4, autoPaused: 1 });
  });
  assert.deepEqual(result, { checked: 4, autoPaused: 1 });
});

test("rejects missing credentials or an insecure destination before making a request", async () => {
  const noRequest = async () => assert.fail("A request must not be made");
  await assert.rejects(runTimerMaintenance("https://teamtrack.example", "", noRequest), /secret/i);
  await assert.rejects(runTimerMaintenance("", "test-secret", noRequest), /URL/i);
  await assert.rejects(runTimerMaintenance("http://teamtrack.example", "test-secret", noRequest), /HTTPS/i);
  await assert.rejects(runTimerMaintenance("https://user:password@teamtrack.example", "test-secret", noRequest), /credentials/i);
});

test("fails an unauthorized or failed run without logging response bodies", async () => {
  for (const status of [401, 500]) {
    await assert.rejects(runTimerMaintenance("https://teamtrack.example", "test-secret", async () => new Response("sensitive response", { status })), error => error.message === `Timer maintenance returned HTTP ${status}.`);
  }
});

test("does not report success for an unexpected response", async () => {
  for (const data of [{}, { checked: 1, autoPaused: 2 }, { checked: -1, autoPaused: 0 }]) {
    await assert.rejects(runTimerMaintenance("https://teamtrack.example", "test-secret", async () => Response.json(data)), /response/i);
  }
});
