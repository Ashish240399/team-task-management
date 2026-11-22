export function formatElapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export const hoursLabel = (h: number) => `${Number(h.toFixed(2))} h`;

export const fmtDate = (iso: string | Date, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) =>
  new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", ...opts });

export const fmtTime = (iso: string | Date) =>
  new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });

export const fmtDateTime = (iso: string | Date) => `${fmtDate(iso, { day: "numeric", month: "short" })} ${fmtTime(iso)}`;

export function timeAgo(iso: string | Date) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** BUG-47: "24 Nov" or "24 Nov → 26 Nov" for YYYY-MM-DD leave dates. */
export const dayRangeLabel = (from: string, to: string) => {
  const d = (x: string) => fmtDate(`${x}T00:00:00Z`, { day: "numeric", month: "short" });
  return to && to !== from ? `${d(from)} → ${d(to)}` : d(from);
};
