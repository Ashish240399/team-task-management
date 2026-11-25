# Daily session token design

Date: 2026-11-25

## User requirements
- Successful login issues a token. The browser uses it for protected server requests until the next 7:00 AM IST, when it expires and login is required again.
- Reject existing/legacy sessions on their next protected request so they sign in under this policy.
- Continue development on dev, then merge and publish main. The user opted out of further design/plan questions during this work.

## Design
Build on the existing per-login random token, HttpOnly secure same-site cookie and server-side hashed session record. Add a versioned, HMAC-authenticated expiry envelope that middleware can validate using Web Crypto. A domain-separated signing key derives from the existing server-only credential-encryption secret (a dedicated SESSION_SIGNING_SECRET can override it). No signing secret is sent to the browser.

All tokens expire at the next 01:30 UTC (07:00 Asia/Kolkata). Login at 06:50 IST expires ten minutes later; login at 10:00 IST expires at 07:00 IST the next day. The old 12-hour/7-day policy and remember-me UI no longer apply. A new policy version on session records and the signed token format invalidate legacy sessions without deleting audit history or other application data.

Middleware verifies token version, signature and expiry for protected pages, APIs and Server Actions. Missing/invalid tokens clear the cookie. Page requests redirect to login; APIs return an uncached 401; Server Actions receive the Next.js action redirect header so old clients navigate to login. Login and static/PWA resources stay accessible; cron keeps its existing independent server bearer-secret authentication. Data handlers continue checking the session record, active user and permissions.

All app-owned frontend API fetches send the browser session cookie and redirect to login on 401. The deployment-version endpoint now requires a valid active session and includes its expiry; the persistent monitor schedules a login redirect at expiry, checks again on visibility/focus/reconnection and skips polling on the login page. Existing build-update detection remains intact for authenticated users.

## Approaches
1. Extend existing database sessions with an authenticated expiry envelope (selected implementation call). Preserves revocation/account checks and lets middleware reject old or forged tokens before work executes.
2. Replace authentication with a new provider or expose a shared frontend API key. These do not fit the existing per-user session model or the requirement for a token issued by login.

## Verification
TDD covers IST cutoff boundaries, signed-token tampering/expiry/legacy rejection, login cookie/session persistence, middleware page/API/action denials, role/revocation behavior, client 401 redirects, idle expiry, authenticated update checks, and removal of the 7-day option. Run full tests, lint, build and typecheck; independent review before dev/main release. Live-test that the pre-release session is rejected, login works, authenticated APIs/update checks work, and anonymous requests get 401. Simulate the 7am boundary in deterministic tests rather than changing production clocks or waiting overnight.
