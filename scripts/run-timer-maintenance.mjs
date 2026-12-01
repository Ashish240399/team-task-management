import { pathToFileURL } from "node:url";

/** External scheduler client. Never follow redirects with the cron credential. */
export async function runTimerMaintenance(baseUrl, secret, request = fetch) {
  if (!secret) throw new Error("The timer maintenance secret is missing.");
  if (!baseUrl) throw new Error("The production URL is missing.");
  const target = new URL("/api/cron/timers", baseUrl);
  if (target.protocol !== "https:") throw new Error("Timer maintenance requires HTTPS.");
  if (target.username || target.password) throw new Error("The production URL must not include credentials.");
  const response = await request(target, {
    method: "GET",
    headers: { Authorization: `Bearer ${secret}` },
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`Timer maintenance returned HTTP ${response.status}.`);
  const { checked, autoPaused } = await response.json();
  if (!Number.isInteger(checked) || !Number.isInteger(autoPaused) || checked < 0 || autoPaused < 0 || autoPaused > checked) {
    throw new Error("Unexpected timer maintenance response.");
  }
  return { checked, autoPaused };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(await runTimerMaintenance(process.env.TEAMTRACK_BASE_URL, process.env.TEAMTRACK_CRON_SECRET)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
