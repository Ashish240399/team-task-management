import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/domain/session-cookie";

export function clearSession<T extends NextResponse>(response: T): T {
  response.cookies.set(SESSION_COOKIE, "", { expires: new Date(0), httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("x-teamtrack-session-expired", "1");
  return response;
}

export function sessionUnauthorized(message = "Your session has ended. Please sign in again.") {
  return clearSession(NextResponse.json({ error: message, code: "SESSION_EXPIRED" }, { status: 401 }));
}
