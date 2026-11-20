import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/domain/session-cookie";

/** Cheap gate: no session cookie → login. Real checks happen on the server for every page and action. */
export function middleware(req: NextRequest) {
  const hasSession = req.cookies.has(SESSION_COOKIE);
  const isLogin = req.nextUrl.pathname === "/login";
  if (!hasSession && !isLogin) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/cron|_next/static|_next/image|favicon.ico|icon.svg|icon-192.png|icon-512.png|manifest.webmanifest|sw.js|offline.html).*)"],
};
