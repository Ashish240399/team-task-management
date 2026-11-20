import "server-only";
import * as webpush from "web-push";
import { PushSubscription } from "./models";

let configured: boolean | null = null;
function ready() {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  configured = !!(pub && priv);
  if (configured) webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@teamtrack.local", pub!, priv!);
  return configured;
}

/** NTF-3: best-effort browser push to every device a user subscribed. Never blocks the action. */
export async function sendPush(userIds: string[], payload: { title: string; body: string; url: string }) {
  if (!ready() || !userIds.length) return;
  try {
    const subs = await PushSubscription.find({ userId: { $in: userIds } }).lean();
    await Promise.all(
      subs.map((s) =>
        webpush
          .sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.keys?.p256dh ?? "", auth: s.keys?.auth ?? "" } }, JSON.stringify(payload), { TTL: 3600 })
          .catch(async (e: { statusCode?: number }) => {
            if (e.statusCode === 404 || e.statusCode === 410) await PushSubscription.deleteOne({ _id: s._id });
          }),
      ),
    );
  } catch (e) {
    console.error("push failed", e);
  }
}
