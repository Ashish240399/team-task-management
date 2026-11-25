import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/domain/session-cookie";

/** Cheap gate: no session cookie → login. Real checks happen on the server for every page and action. */
export function middleware(req: NextRequest) {
  if (req.nextUrl.pathname === "/api/app-version") return NextResponse.next();
  const hasSession = req.cookies.has(SESSION_COOKIE);
  const isLogin = req.nextUrl.pathname === "/login";
  if (!hasSession && !isLogin) {
    // BUG-60: remember where they were going.
    const url = new URL("/login", req.url);
    const dest = req.nextUrl.pathname + req.nextUrl.search;
    if (dest !== "/") url.searchParams.set("next", dest);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/cron|_next/static|_next/image|favicon.ico|icon.svg|icon-192.png|icon-512.png|manifest.webmanifest|sw.js|offline.html).*)"],
};
