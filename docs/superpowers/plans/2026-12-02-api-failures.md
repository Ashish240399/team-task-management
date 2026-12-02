# API Failures Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` to implement the plan task by task. Track progress with the checkboxes.

**Goal** — Make every reported `4xx` and `5xx` request inspectable from its TeamTrack project, with a completion action and automatic deletion.

**Architecture** — A project backend sends a redacted failure event to a write-only HTTPS endpoint. TeamTrack writes one short-lived MongoDB record per failure and loads request and response details on demand. Marking the failure completed changes its database expiry to three days from completion.

**Tech stack** — Next.js App Router and middleware, Node.js crypto, Zod, Mongoose, MongoDB, React, and Vitest.

**Spec and producer guide** — [TeamTrack API failure reporting](../../api-error-reporting.md). Its request and response contract is the source of truth for other project backends.

**Delivery roadmap** — [API Failures phased delivery plan](./2026-12-02-api-failures-phases.md) orders these tasks into phases, adds a Phase 0 for shared helpers, and holds the exit criteria, rollout steps, and progress log.

## Global constraints

- The standalone experience uses TeamTrack and its existing database, with zero new runtime dependencies. The first release collects individual failures. Issue grouping, alerting, and optional links to external log viewers can be evaluated after the core flow works.
- Capture all HTTP `400`–`599` responses. The browser displays both occurrence time and request duration.
- A write-only key maps to one project and environment. Use the existing TeamTrack session for admins and developers assigned to the project to read and complete failures. Only sanitized body fields enter the event. Use `64 KiB` for the event and `16 KiB` per body.
- Expire open failures `14 days` after `occurredAt` and completed failures `3 days` after the first completion. The completion deadline applies even when it falls beyond the original open deadline. Use elapsed UTC days of 24 hours.

## Review focus

- A chunked submission can cross the size limit without a `Content-Length` header. The bounded reader must stop at the limit. Covered by Task 2.
- Two workers can deliver the same event concurrently, retry through a rotated key, or retry after a completed record expires. A duplicate must never create a new failure. Covered by Tasks 1 and 2.
- Recent deployments can report events with equal timestamps, and MongoDB TTL deletion is asynchronous. Pagination must stay stable and expired rows must disappear from reads on time. Covered by Tasks 1 and 3.
- Project membership can be removed before opening or completing a row. Both routes must check current membership and hide cross-project IDs. Covered by Tasks 3 and 4.
- Two users can mark the same failure completed. The first completion sets the timestamp and expiry. Covered by Task 4.
- A project can be deleted while a report is in flight. The late event must be inaccessible, and deletion or the writer must clean up the failure and receipt. Covered by Task 5.

## File map

| Path | Responsibility |
| --- | --- |
| `src/lib/api-failures.ts` | Shared Zod event schema, size and lifetime constants, browser response types, and the display permission helper. |
| `src/server/api-failures/models.ts` | `ApiFailure` and `ApiFailureReceipt` Mongoose models and indexes for `api_failures` and `api_failure_receipts`. |
| `src/server/api-failures/store.ts` | Insert, list, detail, and completion operations with project and expiration constraints. |
| `src/server/api-failures/sources.ts`, `.env.example` | Validate server-only key configuration and resolve a reporting scope. |
| `src/app/api/observability/v1/errors/route.ts`, `src/middleware.ts` | Authenticate producer requests and accept the bounded JSON event without a user session. |
| `src/app/api/projects/[projectId]/api-failures/route.ts`, `src/app/api/projects/[projectId]/api-failures/[failureId]/route.ts` | Session-protected list and detail reads and completion. |
| `src/app/(app)/projects/[id]/page.tsx`, `src/components/projects/project-view.tsx`, `src/components/projects/project-api-failures.tsx` | Show and render the project tab. |
| `src/app/actions/projects.ts`, `src/lib/domain/reset-project-data.ts`, `src/app/api/export/route.ts` | Project deletion, project data reset, and backup exclusion. |
| `docs/api-error-reporting.md`, `README.md` | Copyable producer instructions and discovery from the app README. |

## Task 1 — Validate and store one event per failure

**Interfaces**

- `ApiFailureEvent` is the inferred type from `apiFailureEventSchema` in `src/lib/api-failures.ts`.
- `FailureScope = { projectId: string; environment: string }` uses the MongoDB project ID and the configured environment identifier.
- `recordApiFailure(scope: FailureScope, event: ApiFailureEvent): Promise<{ id: string; duplicate: boolean }>` in `src/server/api-failures/store.ts` inserts the event or returns the original ID from its delivery receipt.

- [ ] Add `src/lib/api-failures.test.ts` for the guide’s valid example, `400` and `599` boundaries, rejection of `399` and `600`, absent versus explicit `null` body, malformed timestamps, disallowed query strings and control characters, and nested fields that hold secrets. Add `src/server/api-failures/store.test.ts` using an ephemeral MongoDB replica set. Assert the unique and TTL indexes exist, an open failure expires 14 days after occurrence, and concurrent identical inserts result in one failure, one receipt, one new response, and the same ID in every response. Simulate TTL removal of a completed failure before the intake window closes and verify a retry returns the original ID without creating a row. Force a transaction abort and verify neither document survives.
- [ ] Run the focused tests and verify they fail while the schema and store are absent.
- [ ] Implement the schema and model. Require printable ASCII for routes and reject `//` prefixes, `?`, `#`, spaces, and backslashes. Parse body objects and arrays as opaque JSON. Reject nested keys matching `authorization`, `cookie`, `setcookie`, `password`, `passwd`, `token`, `accesstoken`, `refreshtoken`, `apikey`, `clientsecret`, `secret`, `cardnumber`, or `cvv` after lowercasing and removing punctuation. Also reject persistence-reserved keys (`__proto__`, `constructor`, `prototype`, and keys starting with `$` or containing `.`) throughout body objects. The producer’s allowlist controls sensitive values inside otherwise valid fields.
- [ ] Persist the failure with `projectId`, `environment`, the validated event, `occurredAt` as a `Date`, nullable `completedAt` and `completedById` initialized to `null`, and `expiresAt = occurredAt + 14 days`. Persist a receipt with `projectId`, `environment`, `eventId`, `failureId`, and `expiresAt = occurredAt + 14 days`, without request, response, or completion fields. Give each collection a TTL `{ expiresAt: 1 }` index with `expireAfterSeconds: 0`. Use the unique `(projectId, environment, eventId)` index on receipts for deduplication. Use list indexes `(projectId, occurredAt desc, _id desc)` and `(projectId, environment, occurredAt desc, _id desc)` to serve the sort for both states. Initialize both collections and their indexes before accepting traffic.
- [ ] Insert the receipt and failure in one MongoDB transaction using an allocated failure ID. On a duplicate-key violation from the receipt’s unique index, load the receipt by its full key and return its original `failureId`. The retry updates neither document. Reject out-of-window events before starting a write, including retries at or after the original 14-day deadline.
- [ ] Run `npm test -- src/lib/api-failures.test.ts src/server/api-failures/store.test.ts` and confirm the validation and MongoDB cases pass.

## Task 2 — Accept events from other projects

**Interfaces**

- `resolveFailureSource(authorization: string | null): FailureScope | null` reads `API_FAILURE_SOURCES` in `src/server/api-failures/sources.ts`. The route handles unavailable configuration as `503`.
- `POST /api/observability/v1/errors` implements the status and response table in the [producer guide](../../api-error-reporting.md#2-send-an-event).

- [ ] Add `src/server/api-failures/sources.test.ts` and `src/app/api/observability/v1/errors/route.test.ts`. Cover a valid key, two keys assigned to the same scope during rotation, invalid and unmapped keys, blank or malformed config, unknown/deleted project, forged project/environment fields, wrong media type, clock skew, expired event, oversized declared length, chunked overflow, and UTF-8 byte limits. Assert both success codes and generic error responses. Add a case to `src/middleware.test.ts` proving that only the exact POST path skips the session requirement.
- [ ] Run the focused tests and verify the new source resolver, route, and middleware behavior are absent.
- [ ] Validate the server-only JSON array once per runtime instance. Require a 64-character lowercase hex digest, a 24-character lowercase hex project ID, and a 1–32 character environment using lowercase letters, digits, and hyphens, beginning with a letter or digit. Reject duplicate digests. Accept bearer keys in the format generated by the guide and match their SHA-256 hex digest to the configured entry. Return `503` for absent or invalid configuration and `401` for an unusable key or a missing target project. Document the environment variable in `.env.example`.
- [ ] In the Node.js route handler, authenticate the caller before reading the body. Require `application/json` with optional UTF-8 charset and either absent or identity content encoding. Check a present `Content-Length`, stream-read up to 64 KiB, cancel on overflow, and use fatal UTF-8 decoding before parsing. Enforce 16 KiB per serialized body, reject timestamps at least 14 days old or more than 5 minutes ahead of server time, and call `recordApiFailure`. Return only the contract fields. Use `Cache-Control: no-store` and keep bearer keys, payloads, raw errors, and validation input out of app logs. Leave the existing session gate in place for every other method/path as currently applicable.
- [ ] Run `npm test -- src/server/api-failures/sources.test.ts src/app/api/observability/v1/errors/route.test.ts src/middleware.test.ts` and confirm the contract passes without a TeamTrack user cookie.

## Task 3 — List and open failures in TeamTrack

**Interfaces**

- `canViewApiFailures(user, memberIds): boolean` uses the existing `isAdmin` and `canDevelop` permissions with project membership for non-admins. QA-only users, nonmember developers, and Product Managers have no log access.
- `FailureSummary` contains `id`, `environment`, `occurredAt`, `durationMs`, `method`, `route`, `statusCode`, `completedAt` as an ISO string or `null`, and `expiresAt` as an ISO string. `FailureDetail` adds optional `requestId`, `requestBody`, and `responseBody`. `FailureList` contains `items: FailureSummary[]`, `environments: string[]`, and `nextCursor: string | null`.
- `listApiFailures(projectId, { environment, status, cursor }): Promise<FailureList>` and `getApiFailure(projectId, failureId): Promise<FailureDetail | null>` are implemented in the store. Read handlers take their project ID from the route and load current membership before calling the store.
- `GET /api/projects/{projectId}/api-failures?environment=staging&status=open&cursor=...` returns `FailureList`. All parameters are optional. The status is `open` by default and accepts `open` or `completed`. Reset the cursor when either filter changes. `GET /api/projects/{projectId}/api-failures/{failureId}` returns `FailureDetail`. Both use the existing `401` session response and return `404` for a missing or inaccessible project or record. Invalid filter or cursor returns `400` after access is checked.

- [ ] Add tests beside both read routes and extend `src/server/api-failures/store.test.ts`. Cover admin and assigned developer access, denial for Product Manager, QA-only, and nonmembers, revoked membership between calls, cross-project record IDs, environment and state filtering, equal timestamps across pages, body-free summaries, and expired records that TTL has yet to delete. Add `src/components/projects/project-api-failures.test.tsx` for loading, empty, failed reads, filtering, load more, date/time and duration display, unavailable bodies, JSON as literal text, and responses that arrive after the filter or selected record changes.
- [ ] Run the new tests and verify the scoped reads and UI are missing.
- [ ] Implement store reads. Filter both queries by project and `expiresAt > now`. Filter list rows by `completedAt` null for **Open** or date for **Completed**. Sort by `occurredAt` then `_id`, descending. Use 25 rows with a 26th lookahead. Encode `occurredAt` and `_id` as a base64url JSON tuple for the cursor and validate its shape, length, UTC timestamp, and ObjectId on input. Use a compound comparison for the next page. Query visible environment values independently of the current filters. Explicitly project out both bodies from list queries and send private, no-store responses from both routes.
- [ ] Compute `canViewApiFailures` from the authenticated actor and project membership in the project page. Show **API Failures** for authorized users beside the existing tabs. Use `authenticatedFetch` to request a list only while this tab is open and detail only when a row is selected. Reuse project time formatting and existing accessible Select and dialog components. Discard stale results on tab, filter, or selection changes and clear detail data on close. Show **Open** and **Completed** filters, default to **Open**, show the scheduled deletion time in details, and show **Load more** only while `nextCursor` exists.
- [ ] Run `npm test -- src/server/api-failures/store.test.ts 'src/app/api/projects/[projectId]/api-failures' src/components/projects/project-api-failures.test.tsx src/components/projects/project-view.test.tsx` and confirm filtering, paging, permission, and detail tests pass.

## Task 4 — Mark a failure completed

**Interfaces**

- `completeApiFailure(projectId: string, failureId: string, actorId: string): Promise<{ completedAt: string; expiresAt: string } | null>` is implemented in the store, with nullable output for a missing or expired record.
- `PATCH /api/projects/{projectId}/api-failures/{failureId}` has no request body. It returns `200` with `completedAt` and `expiresAt`, `401` for no active session, `403` for an invalid or cross-site origin, or `404` for missing, expired, or inaccessible records. The ingest key grants no completion access.

- [ ] Extend the detail route, store, and UI tests. Cover first completion, concurrent and repeated completion, a failure completed on day 13 expiring on day 16, an open failure expiring on day 14, an expired record rejecting completion even while its document still exists, missing/cross-site origin, an ingest key alone, revoked membership, and a cross-project record ID. In the UI, assert successful completion moves the row to **Completed**, shows the deletion deadline, and failed completion keeps the entry open with a retryable error.
- [ ] Run the focused tests and verify the completion behavior is absent.
- [ ] Reuse the detail route’s session and project authorization plus the app’s same-origin mutation check. Atomically match the failure by project and ID with `completedAt: null` and `expiresAt > now`. Set `completedAt = now`, `completedById = actorId`, and `expiresAt = now + 3 days` using a single trusted time reading. If the update matches nothing, read the still-visible record by project and ID and return its existing completion result when present. Leave the delivery receipt and its expiry unchanged. Use the existing TTL index to delete the failure itself.
- [ ] Add **Mark completed** to an open failure’s detail view. Disable duplicate clicks while the request is pending. On success, refresh the list, move the entry out of **Open**, and update the detail view with the completion and deletion times. Keep the detail available in **Completed** until its expiry. Refresh the list on a detail request that returns `404` for a stale row.
- [ ] Run `npm test -- src/server/api-failures/store.test.ts 'src/app/api/projects/[projectId]/api-failures' src/components/projects/project-api-failures.test.tsx` and confirm the action, expiry, and permissions cases pass.

## Task 5 — Close the data lifecycle and verify a real producer

- [ ] Extend tests for `src/app/api/export/route.ts` and `src/lib/domain/reset-project-data.ts`. Add focused producer/deletion tests for a project deleted before ingestion, concurrent deletion during an insert, and another project’s reports surviving deletion. Assert failures and receipts are excluded from the JSON backup and cleared by the project-data reset.
- [ ] Run the focused lifecycle tests and verify they fail against the current behavior.
- [ ] Exclude `api_failures` and `api_failure_receipts` from the app’s JSON backup and register both in `PROJECT_DATA_COLLECTIONS`. After successful project deletion, purge both collections for that project. Schedule the purge after the existing transaction commits, using the planning transaction’s deferred effect. After an ingest write, recheck that the project exists. If it was deleted, remove the scoped failure and receipt and return `401`. The post-commit purge covers rows saved before it runs. The writer’s check covers rows inserted later. If cleanup fails, record a payload-free diagnostic and let the TTL indexes expire any inaccessible rows. The existing full reset discovers collections automatically.
- [ ] Link the integration guide from `README.md`. In a local or staging TeamTrack backed by a test database, configure two keys for the same project with environments `staging` and `production`. Send a `404`, a `502`, and a duplicate, then verify the environment filter and detail display. Mark one failure completed and check both recorded deadlines. Use a controlled test clock to verify that each record becomes inaccessible at its deadline, and a test database with accelerated TTL settings to verify physical deletion. Confirm that a retry of the completed failure cannot bring it back and a nonmember cannot read or complete it. Finally, trigger real `4xx` and `5xx` responses in an instrumented backend and verify that clients still receive the original responses. A successful `200` response creates no event.
- [ ] Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`. Record the results and the staging smoke check with the implementation handoff.
