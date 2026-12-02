# API Failures — Phased Delivery Plan

> **How to use this document.** This is the delivery roadmap for the API Failures feature. Work through the phases in order and do not start a phase until the previous phase's exit criteria pass. Each phase points to the task in [the implementation plan](./2026-12-02-api-failures.md), which lists the step-by-step TDD checklist. The [producer guide](../../api-error-reporting.md) is the source of truth for the external contract. If this roadmap and the guide disagree, the guide wins, and this roadmap must be corrected.
>
> **For agentic workers:** Start each phase with `superpowers:executing-plans` against the matching task in the implementation plan. Use `superpowers:test-driven-development` for every step, and run `superpowers:verification-before-completion` before ticking a phase's exit criteria.

## Outcome

Any project backend can `POST` a redacted `4xx`/`5xx` failure event to TeamTrack with a per-environment key. Admins and assigned developers can see those failures under **Projects → project → API Failures**, open the request and response details, and mark them completed. Open failures are deleted 14 days after they occur. Completed failures are deleted 3 days after their first completion. Duplicate deliveries never create a second record, and that holds even after the original record has been deleted.

## Phase overview

| Phase | Name | Implementation-plan task | Ships to users? | Depends on |
| --- | --- | --- | --- | --- |
| 0 | Groundwork and shared helpers | — (new; see below) | No | — |
| 1 | Data model and storage | Task 1 | No | 0 |
| 2 | Ingestion endpoint | Task 2 | Producers only (behind config) | 1 |
| 3 | Read-only UI | Task 3 | Yes: list and detail | 1, 2 |
| 4 | Mark completed | Task 4 | Yes: completion | 3 |
| 5 | Lifecycle, backup, docs, rollout | Task 5 | Yes: general availability | 1–4 |

Each phase ends in a commit (or a small set of commits) on `dev` with green `npm test`, `npm run typecheck`, and `npm run lint`. Phases 2–5 are independently reviewable. Phase 2 is inert in production until `API_FAILURE_SOURCES` is set, so it can merge before the UI exists.

## Existing code to reuse

These were checked against `dev` at `2f89614`. Reuse them; do not write parallel versions.

| Need | Existing code | Notes |
| --- | --- | --- |
| Session gate bypass for a machine endpoint | `src/middleware.ts` (the `/api/cron` exemption) | Add an exact-path, `POST`-only exemption for `/api/observability/v1/errors`. Do **not** widen the `matcher` regex; keep the change inside `middleware()` so every other path still requires a session. |
| Session user in route handlers | `getCurrentUser()` in `src/server/auth.ts`, `sessionUnauthorized()` in `src/lib/session-response.ts` | Pattern: `src/app/api/projects/[projectId]/sprints/[sprintId]/export/route.ts` (`runtime = "nodejs"`, `dynamic = "force-dynamic"`, `Cache-Control: private, no-store`). |
| Role checks | `isAdmin`, `canDevelop`, `isReadOnly` in `src/lib/domain/permissions.ts` | Product Managers are `readOnly`, so `canDevelop` already excludes them. |
| Project membership | `Project.memberIds` in `src/server/models.ts` | Load membership fresh on every request; never trust a value cached in the client. |
| Same-origin check for mutations | `assertImportOrigin()` in `src/server/task-import/http.ts` | Phase 0 extracts this into a shared helper so the completion `PATCH` and task import use the same check. |
| Transactions and post-commit effects | `withMutationTransaction()`, `deferPlanningEffect()`, `withProjectPlanning()` in `src/server/planning-transaction.ts` | Use `withMutationTransaction` for the failure and receipt insert. Use `deferPlanningEffect` inside `deleteProjectAction` to purge after commit. |
| Replica-set tests | `mongodb-memory-server` (`MongoMemoryReplSet` already used in `tests/e2e/task-import.ts`) | Transactions need a replica set; a standalone memory server is not enough for Phase 1. |
| Schema validation | `zod` (already a dependency) | No new runtime dependencies are allowed. |
| Client fetch | `authenticatedFetch()` in `src/lib/api-client.ts` | Handles session expiry consistently with the rest of the app. |
| Project tabs | `Tabs` / `TabsTrigger` in `src/components/projects/project-view.tsx` | Add the tab after **Report**, and render it only when `canViewApiFailures` is true. |
| Backup exclusions | Exclusion list in `src/app/api/export/route.ts` | Add `api_failures` and `api_failure_receipts`. |
| Project-data reset | `PROJECT_DATA_COLLECTIONS` in `src/lib/domain/reset-project-data.ts` | Register both collections. |

---

## Phase 0 — Groundwork and shared helpers

**Goal.** Make the small refactors the later phases depend on, so feature commits only contain feature code.

**Scope**

1. Extract the same-origin check from `src/server/task-import/http.ts` into `src/server/http/same-origin.ts`, exporting `isSameOriginRequest(request): boolean`. Keep `assertImportOrigin` as a thin wrapper so task import behaves the same. Move or duplicate its tests.
2. Add a reusable replica-set test helper, for example `src/server/test-utils/replset.ts`, that starts a `MongoMemoryReplSet`, connects Mongoose, and tears down cleanly. Base it on `tests/e2e/task-import.ts`.
3. Add `API_FAILURE_SOURCES=` to `.env.example` with a comment linking to `docs/api-error-reporting.md`. Leave it empty so ingestion stays disabled by default.

**Exit criteria**

- [ ] The existing task-import tests pass unchanged.
- [ ] A smoke test using the replica-set helper can run a transaction.
- [ ] `npm test`, `npm run typecheck`, and `npm run lint` are green.

---

## Phase 1 — Data model and storage (Task 1)

**Goal.** Validate an event and store it exactly once, with automatic expiry. Nothing in this phase is reachable over HTTP.

**Deliverables**

- `src/lib/api-failures.ts`: `apiFailureEventSchema` (Zod), size and lifetime constants (`EVENT_MAX_BYTES = 64 KiB`, `BODY_MAX_BYTES = 16 KiB`, `OPEN_TTL_MS = 14 d`, `COMPLETED_TTL_MS = 3 d`, `MAX_FUTURE_SKEW_MS = 5 min`), and the `FailureSummary`, `FailureDetail`, and `FailureList` types for Phase 3.
- `src/server/api-failures/models.ts`: the `ApiFailure` model (`api_failures`) and the `ApiFailureReceipt` model (`api_failure_receipts`), with TTL indexes on `expiresAt`, a unique receipt index on `(projectId, environment, eventId)`, and both list indexes.
- `src/server/api-failures/store.ts`: `recordApiFailure(scope, event)`, which inserts the receipt and failure in one transaction and returns the original ID for a duplicate.

**Key decisions**

- The receipt is the deduplication key, not the failure. Because the receipt lives for the full 14-day intake window, a retry after a completed failure expires still returns `duplicate: true`.
- Deny-listed body keys (`authorization`, `cookie`, `password`, `token`, …) and persistence-reserved keys (`__proto__`, keys starting with `$` or containing `.`) are **rejected**, not stripped. A producer that sends them has a bug and must see a `400`.
- Every lifetime is computed from one trusted `now` reading per operation.

**Exit criteria**

- [ ] Every Task 1 test case passes, including concurrent identical inserts and a forced transaction abort.
- [ ] Index creation is asserted in tests and runs before first use (`Model.init()`).

---

## Phase 2 — Ingestion endpoint (Task 2)

**Goal.** External backends can deliver events. The endpoint behaves exactly as the guide's result table describes.

**Deliverables**

- `src/server/api-failures/sources.ts`: parses `API_FAILURE_SOURCES` once per runtime instance and resolves `Authorization: Bearer <key>` to `{ projectId, environment }` by SHA-256 digest. Compare digests in constant time (`crypto.timingSafeEqual`) or through a `Map` keyed by digest.
- `src/app/api/observability/v1/errors/route.ts`: the `POST` handler. It authenticates first, then checks media type and encoding, stream-reads at most 64 KiB, decodes UTF-8 with `fatal: true`, validates, checks the time window, and calls `recordApiFailure`.
- `src/middleware.ts`: an exact `POST /api/observability/v1/errors` bypass, with a test in `src/middleware.test.ts`.

**Order of checks** (this decides which status a client sees)

1. Configuration missing or invalid → `503 unavailable`
2. Key missing, unknown, or mapped to a project that does not exist → `401 invalid_key`
3. Wrong `Content-Type` or non-identity `Content-Encoding` → `415`
4. `Content-Length` over the limit, or the streamed body crosses it → `413`
5. Invalid UTF-8, invalid JSON, schema failure, or timestamp outside the window → `400 invalid_event`
6. A body field over 16 KiB → `413`
7. Stored → `201`; duplicate → `200`

**Security notes**

- Never log the bearer key, payload, validation input, or raw database errors. Log only the event ID and status.
- Every response sets `Cache-Control: no-store`. Error bodies are the fixed strings from the guide.
- The key grants write access only. It never authorizes a read or a completion.

**Exit criteria**

- [ ] Every Task 2 test case passes, including chunked overflow without `Content-Length` and key rotation with two digests.
- [ ] A manual `curl` against `npm run dev`, with a test key in `.env.local`, returns `201`, then `200` with the same ID.
- [ ] With `API_FAILURE_SOURCES` unset, the endpoint returns `503` and no other route behaves differently.

---

## Phase 3 — Read-only UI (Task 3)

**Goal.** Authorized users can list, filter, page through, and open failures. There is no write action yet.

**Deliverables**

- `canViewApiFailures(user, memberIds)` in `src/lib/api-failures.ts`: `isAdmin(user) || (canDevelop(user) && memberIds.includes(user.id))`.
- Store reads `listApiFailures` and `getApiFailure`. Both always filter on `expiresAt > now` (TTL deletion runs every ~60 s, so reads must not depend on it). List queries project out both bodies.
- `GET /api/projects/[projectId]/api-failures` (list) and `GET /api/projects/[projectId]/api-failures/[failureId]` (detail). An inaccessible project or record returns `404`, never `403`, so record IDs do not leak across projects.
- `src/components/projects/project-api-failures.tsx`, plus the tab wiring in `project-view.tsx` and `projects/[id]/page.tsx`.

**UI behaviour**

- Defaults to **Open** with all environments, newest first, 25 rows per page, and **Load more** while `nextCursor` is set.
- Each row shows environment, `METHOD /route`, status, time, and duration. The detail dialog adds the request ID, request and response JSON rendered as literal text, **Body unavailable** when a body is absent, the exact UTC timestamp, and the scheduled deletion time.
- Data is fetched only while the tab is open. A response that arrives after the user changed tab, filter, or selection is discarded.

**Exit criteria**

- [ ] Every Task 3 test case passes, including revoked membership between calls and equal-timestamp paging.
- [ ] Manual check with test data: an admin and an assigned developer see the tab; a Product Manager, a QA-only user, and a non-member developer do not, and get `404` from the API.

---

## Phase 4 — Mark completed (Task 4)

**Goal.** Users can mark a failure completed, which shortens its lifetime to 3 days from that moment.

**Deliverables**

- `completeApiFailure(projectId, failureId, actorId)` in the store. It performs one atomic `findOneAndUpdate` on `{ _id, projectId, completedAt: null, expiresAt: { $gt: now } }`. If that matches nothing, it reads the visible record and returns its existing completion, so a second click is idempotent.
- `PATCH /api/projects/[projectId]/api-failures/[failureId]`: same authorization as the detail `GET`, plus the shared same-origin check from Phase 0 (`403` on failure).
- A **Mark completed** button in the detail view. It is disabled while the request is pending. On success the list refreshes, the row moves to **Completed**, and the detail view shows the new deletion time.

**Key decisions**

- Completion never touches the receipt, so the 14-day deduplication window is unchanged.
- The 3-day deadline can fall after the original 14-day deadline (completed on day 13 → deleted on day 16). This is intended.

**Exit criteria**

- [ ] Every Task 4 test case passes, including concurrent completion and an expired-but-not-yet-deleted record returning `404`.
- [ ] Manual check: complete a record in two browser tabs at once; both show the same `completedAt`.

---

## Phase 5 — Lifecycle, backup, docs, rollout (Task 5)

**Goal.** Close the data lifecycle around project deletion, keep failure data out of backups, and verify the feature against a real producer.

**Deliverables**

- `src/app/api/export/route.ts`: exclude `api_failures` and `api_failure_receipts`.
- `src/lib/domain/reset-project-data.ts`: add both collections to `PROJECT_DATA_COLLECTIONS`.
- `deleteProjectAction` in `src/app/actions/projects.ts`: queue a purge of both collections for the project with `deferPlanningEffect`, so it runs after commit.
- The ingestion route: after a successful insert, recheck that the project still exists. If it does not, delete the just-written failure and receipt and return `401`. If cleanup fails, log a payload-free diagnostic; the TTL indexes are the backstop.
- `README.md`: link to `docs/api-error-reporting.md`.

**Rollout steps**

1. **Local.** Run the guide's §4 verification against `npm run dev` with a local replica set.
2. **Staging.** Generate keys for one pilot project with two environments (`staging`, `production`). Add the digests to `API_FAILURE_SOURCES` in the Vercel project's **Preview** environment and deploy. Run guide §4 again, including the non-member check.
3. **Pilot producer.** Instrument one real backend's staging environment by following guide §3. Confirm that real `4xx`/`5xx` responses appear, that clients still receive their original responses, and that a `200` produces nothing.
4. **Production.** Add the production digests and deploy. Watch for one day.
5. **Expand.** Onboard further backends one at a time, each with its own key.

**Exit criteria**

- [ ] Every Task 5 test case passes.
- [ ] `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` are green; record their output in the handoff.
- [ ] The staging smoke check is complete and recorded, including a check of physical TTL deletion on a test database with accelerated expiry.

---

## Risks and mitigations

| Risk | Mitigation | Phase |
| --- | --- | --- |
| Producers send secrets or personal data | Producer-side allowlist (guide §3), server-side rejection of deny-listed keys, 16 KiB body cap, no failure data in backups | 1, 5 |
| A leaked reporting key | The key is write-only and scoped to one project and environment; revoke it by removing its digest and redeploying | 2 |
| Flood of events from a misbehaving producer | 64 KiB event cap and 14-day TTL bound storage. If abuse appears, add per-key rate limiting (`429`, which producers already retry) as a follow-up | 2 / later |
| The middleware bypass widens accidentally | Exact path and method match, with a test asserting neighbouring paths still need a session | 2 |
| MongoDB TTL deletion lags | Every read and the completion update filter on `expiresAt > now` | 3, 4 |
| A transaction fails on a non-replica-set deployment | Production already requires Atlas or a replica set (see `.env.example`); tests use `MongoMemoryReplSet` | 0, 1 |

## Out of scope for v1

Issue grouping and fingerprinting, alerting and notifications, links to external log viewers, a TeamTrack UI for managing keys (keys stay in environment configuration), per-key rate limiting, and capturing domain errors returned over HTTP `200`. Revisit these after Phase 5 has run in production for at least one sprint.

## Progress log

Minor review notes that were not fixed, and the open middleware decision, are listed in [API Failures — deferred review notes](../../qa/2026-12-02-api-failures-deferred-review-notes.md).

Record each phase's completion here with the commit hash and the date.

| Phase | Status | Commit | Date | Notes |
| --- | --- | --- | --- | --- |
| 0 | Done | 1cba478..3d76f30 | 2026-12-02 | Shared same-origin check, replica-set test helper, API_FAILURE_SOURCES documented. Suite 177 files / 1807 tests, typecheck + lint clean. Fresh review: no Critical/Important; 2 Minors fixed, 2 deferred (test-utils import lint rule, shared Mongo version in e2e). |
| 1 | Done | 1cba478..9b38e1d (+34a3f39 review fix) | 2026-12-02 | Event schema, ApiFailure + receipt models, recordApiFailure with transactional dedup. Fresh review: 1 Important fixed (unstorable NUL/_bsontype keys), 4 Minors deferred. |
| 2 | Done | 34a3f39..b2c6745 (+94c6cfc review fix) | 2026-12-02 | Key resolution, POST ingestion route, exact-path middleware bypass; curl smoke against next dev passed. Fresh review: deep-nesting 5xx fixed; **open decision:** middleware matcher still buffers up to 10 MB before the 64 KiB reader (see ledger). 4 Minors deferred. |
| 3 | Done | b2c6745..2845d6e (+fe92a68 review fix) | 2026-12-02 | Store reads with stable cursor paging, session-protected list/detail routes, API Failures tab and panel. Browser smoke with 5 roles passed. Fresh review: no Critical/Important; 1 Minor raised and fixed (row screen-reader names), 5 deferred. |
| 4 | Done | 2845d6e..fe92a68 (+ecad5eb review fix) | 2026-12-02 | completeApiFailure (first completion wins, 3-day expiry, receipt untouched), PATCH route with same-origin check, Mark completed in the dialog. Two-tab browser smoke passed. Fresh review: stale-filter refresh fixed; 5 Minors deferred. |
| 5 | Code done; rollout pending | 5d718c1..46164c9 | 2026-12-02 | Backup exclusion, project-data reset, post-commit purge on project deletion, post-insert recheck, README link. Local guide §4 run: 15/15 pass incl. accelerated TTL deletion. Fresh review: no Critical/Important, 6 Minors deferred. **Pending owner:** staging keys + Preview env, pilot backend, production keys (rollout steps 2–5). |
