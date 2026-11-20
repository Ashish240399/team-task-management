import "server-only";
import { getSettings } from "./work";
import { workDateOf } from "@/lib/domain/time";
import { addDays, weekday } from "@/lib/domain/capacity";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Read ?from&to with a sensible default ("week" = this Mon–Sun, "30d" = last 30 days). */
export async function readRange(sp: { from?: string; to?: string }, fallback: "week" | "30d") {
  const { timezone } = await getSettings();
  const today = workDateOf(new Date(), timezone);
  if (sp.from && sp.to && ISO.test(sp.from) && ISO.test(sp.to) && sp.from <= sp.to) return { from: sp.from, to: sp.to, today };
  if (fallback === "week") {
    const monday = addDays(today, -((weekday(today) + 6) % 7));
    return { from: monday, to: addDays(monday, 6), today };
  }
  return { from: addDays(today, -29), to: today, today };
}
