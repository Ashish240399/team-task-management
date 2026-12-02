import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/domain/session-cookie";
import { verifySessionToken } from "@/lib/domain/session-token";
import { clearSession, sessionUnauthorized } from "@/lib/session-response";

/** Verify token signature and cutoff before routing; handlers also check revocation and roles. */
export async function middleware(req: NextRequest) {
  const isLogin = req.nextUrl.pathname === "/login";
  if (isLogin || req.nextUrl.pathname === "/api/cron") return NextResponse.next();
  // Other backends report failures with a write-only bearer key; the route authenticates them itself.
  if (req.method === "POST" && req.nextUrl.pathname === "/api/observability/v1/errors") return NextResponse.next();
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const valid = token && await verifySessionToken(token, process.env.SESSION_SIGNING_SECRET || process.env.CREDENTIAL_ENC_KEY || "");
  if (!valid) {
    if (req.nextUrl.pathname.startsWith("/api/")) return sessionUnauthorized();
    // BUG-60: remember where they were going.
    const url = new URL("/login", req.url);
    const dest = req.nextUrl.pathname + req.nextUrl.search;
    if (dest !== "/") url.searchParams.set("next", dest);
    if (req.method === "POST" && req.headers.has("next-action")) {
      return clearSession(new NextResponse(null, { status: 303, headers: { "x-action-redirect": `${url};replace`, "Content-Type": "text/plain" } }));
    }
    return clearSession(NextResponse.redirect(url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/cron|_next/static|_next/image|favicon.ico|icon.svg|icon-192.png|icon-512.png|manifest.webmanifest|sw.js|offline.html).*)"],
};
