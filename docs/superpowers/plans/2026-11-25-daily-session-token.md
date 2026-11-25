# Daily Session Token Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans task-by-task with TDD.

**Goal:** A per-login authenticated token lasts until the next 7am IST; legacy and expired sessions must sign in again.
**Architecture:** Retain database sessions and HttpOnly cookies; add an edge-compatible signed expiry envelope, enforce it in middleware and server authentication, and centralize frontend 401 handling/idle expiry.
**Tech Stack:** Existing Next.js 15, Web Crypto HMAC, MongoDB/Mongoose, React, Vitest; no new dependencies.
**Spec:** docs/superpowers/specs/2026-11-25-daily-session-token-design.md

## Global Constraints
- Work on dev, push dev, merge into main and verify deployment.
- Token expiry is the next 07:00 Asia/Kolkata, including exactly at cutoff. No automatic token renewal.
- Reject legacy tokens and session records; preserve accounts, saved work, timers and audit records.
- Signing secrets remain server-only; browser sends a Secure/HttpOnly/SameSite cookie automatically.
- APIs require authentication, including app-version. Login/static/PWA resources are public; cron retains bearer-secret auth.
- User approved proceeding without further design/plan questions; execute inline.

## Review Focus
- Just-before, exactly-at and just-after 7am, month/year rollover and midnight UTC (Task 1).
- Forged expiry, wrong signing secret, malformed/legacy token and stale session version (Tasks 1/2).
- Next.js Server Action requests need a recognizable action redirect, rather than an HTML response error (Task 2).
- Old open clients and new clients must lose authorization after expiry; API 401 must not be confused with role 403 (Tasks 2/3).
- Deployment updates must keep polling for logged-in users while login stays usable without a token (Task 3).

### Task 1: Cutoff and signed token
**Files:** src/lib/domain/session.ts, session.test.ts; new src/lib/domain/session-token.ts and tests; src/lib/domain/session-cookie.ts.
**Interfaces:** sessionExpiry(remember:boolean, now:Date):Date preserves the calling signature but returns next7am; createSessionToken(nonce:string,expiresAt:Date,secret:string):Promise<string>; verifySessionToken(token:string,secret:string,now?:Date):Promise<{expiresAt:number}|null>; SESSION_POLICY_VERSION=2.
- [x] Write failing cutoff table tests and real HMAC tests for valid/tampered/legacy/wrong-key/expired tokens.
- [x] Run RED, implement deterministic cutoff and Web Crypto envelope, run GREEN.

### Task 2: Server login and request authentication
**Files:** src/server/auth.ts, models.ts, action.ts, new auth.test.ts; src/middleware.ts/test; src/server/assistant/identity.ts/test; src/app/api/app-version/route.ts/test; export route/test; shared unauthorized-response helper; Assistant route error handling as needed.
**Interfaces:** Login sets signed token cookie expiring at next7am and stores hash/authVersion2. getCurrentUser verifies token and filters active, nonexpired policy2 records. Middleware is async and rejects missing/invalid token by request kind, clearing cookies. Data APIs use 401 for missing authentication and retain 403 for roles.
- [x] Write failing login/legacy/session/cookie/API/action middleware tests before each behavior change.
- [x] Run RED, implement shared enforcement, run GREEN across auth/API/Assistant/action tests.

### Task 3: Frontend token use, expiry and release
**Files:** new src/lib/api-client.ts and tests; deployment-updates component/tests; assistant-view, command-card, settings-view fetch callers; login-form/tests; README authentication/update documentation.
**Interfaces:** authenticatedFetch(input,init) sends same-origin credentials and redirects on401. Authenticated app-version returns version and sessionExpiresAt; the monitor schedules expiry, handles401, and skips /login. Login form describes daily7am expiry and removes obsolete remember checkbox.
- [x] Write failing client credential/401, idle cutoff, login-page skip, authenticated update and login UI tests.
- [x] Run RED, implement clients and policy copy, run GREEN.
- [x] Run full tests, lint, production build, then typecheck; obtain independent review and fix material findings with TDD.
- [ ] Push dev, merge dev into main after verification, publish main and confirm the exact Vercel deployment. Verify old-session redirect, admin sign-in, authenticated APIs and anonymous401 live in the authorized in-app browser. Do not create persistent test records.
