# Deployment Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Load fresh deployments on opening and require active users to refresh through a blocking update popup.
**Architecture:** Embed one build version in the client/server bundle, expose an uncached version endpoint, and mount a persistent client monitor in the root layout. Keep service-worker page navigations fresh and invalidate only TeamTrack caches when refreshing.
**Tech Stack:** Existing Next.js 15, React, Radix, Vitest and service worker; no new dependency.
**Spec:** docs/superpowers/specs/2026-11-25-deployment-refresh-design.md

## Global Constraints
- Work on dev, push dev, then merge dev into main and push main only after verification.
- Check every 30 seconds while visible and on focus/visibility/online/history restoration.
- Active-session popup stays open until refresh; no Escape, outside-click, close or cancel dismissal.
- Preserve sessions, current route/query/hash, timers, offline fallback and push subscriptions.
- Do not reload for offline/failed/malformed checks. Guard stale-startup automatic reloads against loops.
- User approved proceeding without further design/plan questions; execute inline.

## Review Focus
- First check completing after user interaction must prompt rather than discard work (Task 2).
- Blocked session storage must not create an automatic reload loop (Task 1/2).
- HTTP and service-worker caches must not mask new versions (Tasks 1/3).
- Another app dialog or client navigation must not dismiss the update prompt (Task 2).
- Old deployments may finish checks after unmount; ignore their results and abort requests (Task 2).

### Task 1: Version endpoint and refresh boundary
**Files:** next.config.ts; src/lib/build-version.ts; src/lib/deployment-refresh.ts and its tests; src/app/api/app-version/route.ts and route.test.ts; src/middleware.ts.
**Interfaces:** APP_VERSION is a build-time constant; GET /api/app-version returns {version:string} with no-store cache headers. refreshDeployment(version:string, browser:RefreshBrowser=window):Promise<void> clears only caches named teamtrack-* and navigates with a version cache-buster while preserving route/query/hash.
- [x] Write failing tests for the public version response/cache headers, non-private marker, refresh URL preservation, TeamTrack-only cache removal, cache failures and reload guard storage failures.
- [x] Run focused tests and confirm expected failures.
- [x] Implement shared build marker using VERCEL_DEPLOYMENT_ID or a unique local production fallback in next.config env. Exempt only the version endpoint from the cheap login middleware gate. Implement refresh boundary and startup guard.
- [x] Run focused tests and require pass.

### Task 2: Persistent monitor and mandatory popup
**Files:** src/components/shell/deployment-updates.tsx and deployment-updates.test.tsx; src/app/layout.tsx.
**Interfaces:** DeploymentUpdates consumes APP_VERSION, fetches the public endpoint without credentials/cache, and calls refreshDeployment only on stale initial load (once) or the Refresh now click.
- [x] Write failing tests for matching version/no popup, stale startup auto-refresh and loop guard, active-periodic/focus/visibility/online/history detection, interaction during initial check, disabled dismissal, no dismissal on repeated results, refresh action, offline/invalid responses, hidden-tab throttling, and unmount cleanup.
- [x] Run tests and confirm expected failures.
- [x] Implement an abortable single-flight monitor and a modal mounted outside route content with focus trapping, a high overlay layer and one Refresh now action. Keep the prompt visible through refresh attempts. Explain unsaved form loss in the popup.
- [x] Run tests and require pass.

### Task 3: Cache freshness, review and release verification
**Files:** public/sw.js; src/components/shell/sw-register.tsx and tests; src/lib/domain/pwa-qa.test.ts; README.md.
**Interfaces:** Service-worker registration bypasses the worker script HTTP cache; navigation fetches use cache:no-store, preserving offline fallback and hash-addressed asset caching.
- [x] Write failing worker/registration tests for fresh navigation requests and updateViaCache:none.
- [x] Run tests and confirm expected failures.
- [x] Implement freshness settings, document rollout behavior and update prompt.
- [x] Run full npm test, npm run lint, npm run build, then npm run typecheck sequentially after build. Require all pass.
- [x] Obtain independent review, reproduce/fix material findings with TDD.
- [ ] Commit/push dev, merge dev into current main without rewriting history, push main and verify the exact Vercel deployment.
- [ ] Load release A in the authorized in-app browser, publish a second reviewed documentation-only deployment B through dev/main to exercise real update detection. Verify the existing tab cannot dismiss the popup, Refresh now loads B and preserves the page, and a fresh opening loads B without a popup. Record screenshots and final remote/working-tree state.
