import { APP_VERSION } from "@/lib/build-version";

export const dynamic = "force-dynamic";

/** No identity or application data: old and signed-out clients can check safely. */
export function GET() {
  return Response.json({ version: APP_VERSION }, { headers: {
    "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
    "CDN-Cache-Control": "no-store",
    "Vercel-CDN-Cache-Control": "no-store",
  } });
}
