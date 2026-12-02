# API Failures — deferred review notes

Each phase of the API failures feature ([phased plan](../superpowers/plans/2026-12-02-api-failures-phases.md), [producer guide](../api-error-reporting.md)) ended with an independent code review. Every Critical and Important finding was fixed before the phase was marked done. This page lists what was left: one open decision and 28 minor notes. None of them affects correctness under normal use. Each row names the phase whose review raised it.

## Open decision

| Item | Detail | Options |
| --- | --- | --- |
| **The reporting endpoint still passes through the session middleware** | In a running Next.js app, a request matched by the middleware has its body buffered by Next (up to 10 MB, `middlewareClientMaxBodySize`) before the route handler runs. So the route's 64 KiB streaming limit protects the handler but not the server's memory: any request to `POST /api/observability/v1/errors`, including one without a key, can make the server hold about 10 MB. Every other `POST` route already behaves this way, so this is not a new exposure. Raised in the Phase 2 review. | **A.** Exclude the exact path from the `matcher` in `src/middleware.ts` (next to `api/cron`). The route already authenticates its own bearer key, and other methods would get 405 from Next instead of 401. The Phase 2 plan said not to widen the matcher, so this needs the owner's approval. **B.** Keep it as is and accept the 10 MB-per-request behaviour. |

## Behaviour and UI

| # | Note | Where | Phase |
| --- | --- | --- | --- |
| 1 | A failed **Load more** shows no message; the button just comes back. | `src/components/projects/project-api-failures.tsx` | 3 |
| 2 | Loading, empty and error states are not in an `aria-live` region, so screen readers don't announce them when a filter changes. | `project-api-failures.tsx` | 3 |
| 3 | The environment filter shows a blank value if every failure of the selected environment expires. | `project-api-failures.tsx` | 3 |
| 4 | **Mark completed** reloads only the first page, so anyone who used **Load more** loses their place. | `project-api-failures.tsx` | 4 |
| 5 | A 403 from the same-origin check shows "Try again", which cannot succeed. Only reachable through a misconfigured deployment. | `project-api-failures.tsx` | 4 |
| 6 | An unexpected database error in the list or detail route returns Next's bare 500 (no `no-store` header) instead of a 503 like the ingestion route. The panel handles it as an error. | `src/app/api/projects/[projectId]/api-failures/**`, `src/server/api-failures/http.ts` | 3 |
| 7 | `401 invalid_key` has no `WWW-Authenticate: Bearer` header (RFC 9110). Producers don't depend on it. | `src/app/api/observability/v1/errors/route.ts` | 2 |

## Data edge cases

| # | Note | Where | Phase |
| --- | --- | --- | --- |
| 8 | Lone UTF-16 surrogates in body strings (for example `"\ud800"`) are stored as U+FFFD instead of being rejected. | `src/lib/api-failures.ts` (`isSafeBody`) | 1 |
| 9 | `durationMs: -0` is accepted and stored as `-0`. Cosmetic. | `src/lib/api-failures.ts` | 1 |
| 10 | A delivery that races the TTL sweep at exactly the 14-day deadline can store a row that is already expired (hidden at once, deleted by TTL) and answer `duplicate: false`. Needs the 60-second TTL sweep to land inside one request. | `src/server/api-failures/store.ts` | 1 |

## Robustness and logging

| # | Note | Where | Phase |
| --- | --- | --- | --- |
| 11 | No lint rule stops app code from importing the test-only helper in `src/server/test-utils/`. It imports the devDependency `mongodb-memory-server`, which would break a production build. A `no-restricted-imports` rule for non-test files would guard it. | `eslint.config.mjs` | 0 |
| 12 | The MongoDB test version `8.0.9` is defined in `src/server/test-utils/replset.ts` (`TEST_MONGODB_VERSION`) and hardcoded again in `tests/e2e/task-import.ts`. | both files | 0 |
| 13 | `deleteProjectAction` ignores the return value of `deferPlanningEffect`. It is always `true` under `withProjectPlanning` today; a comment or a logged assertion would guard future changes. Don't fall back to purging immediately, which would purge before the commit. | `src/app/actions/projects.ts` | 5 |
| 14 | If the post-insert project recheck throws, the 503 log says "could not store event" although the event was stored. | `src/app/api/observability/v1/errors/route.ts` | 5 |

## Test gaps

| # | Note | Where | Phase |
| --- | --- | --- | --- |
| 15 | The store's own memoized `ready()` (collection and index creation before the first write) is not tested directly; the test's `beforeAll` and Mongoose `autoIndex` also build the indexes. | `src/server/api-failures/store.test.ts` | 1 |
| 16 | The test "ignores project and environment fields forged into the event" actually asserts a 400; it should be named "rejects…". | `src/app/api/observability/v1/errors/route.test.ts` | 2 |
| 17 | Untested ingestion paths: a database failure during the project lookup (503); an out-of-window event with an oversized body (400 before 413); an oversized body that is also malformed JSON (413 before 400). | `route.test.ts` (ingestion) | 2 |
| 18 | The trailing-space `Authorization` cases in the key tests cannot reach the route, because fetch `Headers` trims values. | `src/server/api-failures/sources.test.ts` | 2 |
| 19 | "Clears details on close" is not proven on its own (opening another row also resets the state). | `src/components/projects/project-api-failures.test.tsx` | 3 |
| 20 | The second detail stale-response guard (after `response.json()`) and the Load-more-then-filter-change race are untested. | `project-api-failures.test.tsx` | 3 |
| 21 | The route test "returns the bodies and request ID of one failure" seeds and asserts no request ID. The store test covers it. | `src/app/api/projects/[projectId]/api-failures/route.test.ts` | 3 |
| 22 | The `current()` guard in `markCompleted` (dialog closed or another row opened while saving) has no dedicated test. | `project-api-failures.test.tsx` | 4 |
| 23 | The UI success test checks that the row left **Open**, not that it appears under **Completed**. Store and route tests cover the Completed list. | `project-api-failures.test.tsx` | 4 |
| 24 | The route's repeat-completion test fires two `PATCH` requests milliseconds apart. The store test with explicit times is the real guard. | `src/app/api/projects/[projectId]/api-failures/route.test.ts` | 4 |
| 25 | "Keeps another project's reports" uses different event IDs per project, so it would not catch a discard filter missing `projectId` or `environment`. | `route.test.ts` (ingestion) | 5 |
| 26 | The cleanup-failure test checks that some log line was written, not the discard message itself. | `route.test.ts` (ingestion) | 5 |
| 27 | No route test for a duplicate delivery (200) turning into 401 for a deleted project, and no direct store test for `discardApiFailure`. | `route.test.ts` (ingestion), `store.test.ts` | 5 |
| 28 | The purge-after-commit order is tested against a mocked transaction. The real deferral is covered separately by `src/server/planning-transaction.test.ts`. | `src/app/actions/admin-delete.test.ts` | 5 |

## Rollout reminder

The code is complete on `dev`. Reporting stays off until `API_FAILURE_SOURCES` is set. Going live needs the owner: generate keys (guide §1), add the digests to Vercel's Preview environment and run the guide's §4 checks on staging, including one **Mark completed** (the Phase 4 review noted a TLS-terminating proxy could make the same-origin check reject it), connect a pilot backend (guide §3), then add production keys.
