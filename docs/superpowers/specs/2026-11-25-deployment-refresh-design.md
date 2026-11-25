# Deployment refresh design

Date: 2026-11-25

## Intent
Users must receive the latest deployed app when opening it. Users already in the app must see a blocking update prompt until they refresh.

## Approach
Use a build-specific public version marker embedded in the client and returned by an uncached, public version endpoint. This detects every deployment independently of service-worker file changes. A service-worker-only alternative misses ordinary code deployments because the current public/sw.js is static across builds.

## Behavior
- Normal page openings fetch fresh HTML. If a stale build loads, the initial version check automatically reloads it once for the detected version, with a guard against refresh loops.
- Existing sessions check the version every 30 seconds while visible and when the tab becomes visible, regains focus, returns from browser history, or reconnects.
- A newly detected deployment in an active session opens a modal: "A new version is available" with "Refresh now". The user cannot dismiss it using Escape, outside clicks, a close button, navigation inside the app, or another application modal. The rest of the app is blocked.
- Refresh keeps the same path, ordinary query parameters and hash, bypasses stale navigation caches and clears only TeamTrack-owned service-worker caches. The update prompt remains until navigation succeeds.
- Failed/offline/malformed version checks do not force a refresh or show a false update. Retry later. Production-only monitoring avoids development hot-reload interference.
- Preserve authentication, sessions, running timers, offline fallback and push subscriptions. Unsaved form input is lost on the requested full refresh; explain this in the popup.

## Scope and verification
Extend the existing Next.js, React, Radix and service-worker setup. Use the Vercel deployment identifier (with a unique local production-build fallback); expose no secrets or private data. Test cache headers/version response, automatic initial refresh and its loop guard, periodic/focus/reconnect detection, blocking dialog behavior, refresh URL/cache handling, offline failures and cleanup. Run the complete tests, typecheck, lint and production build. Use the previously authorized visible in-app browser for live verification after the authorized main/Vercel release workflow.

## Rollout constraint
A tab running code from before this feature cannot gain the new listener without loading this release once. Subsequent deployments are detected automatically.
