import { APP_VERSION } from "@/lib/build-version";
import { getCurrentUser } from "@/server/auth";
import { sessionUnauthorized } from "@/lib/session-response";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return sessionUnauthorized();
  return Response.json({ version: APP_VERSION, sessionExpiresAt: user.sessionExpiresAt, serverNow: Date.now() }, { headers: {
    "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
    "CDN-Cache-Control": "no-store",
    "Vercel-CDN-Cache-Control": "no-store",
  } });
}
