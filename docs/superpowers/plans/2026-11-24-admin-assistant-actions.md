# Admin Assistant Action Execution Plan

> Use Superpowers TDD and the parallel-agent skill for independent adapter domains. The user explicitly requires complete action execution in chat, with targeted collection of missing inputs, and already delegated design decisions. The previous read-only milestone did not satisfy that requirement.

**Goal:** Execute every supported Admin operation from chat, collecting missing fields, preserving drafts, and confirming exact server-owned payloads. Credentials and browser operations use secure controls inside chat, never a redirect to finish a normal operation.

**Spec:** `docs/superpowers/specs/2026-11-24-admin-assistant-design.md` (original full design).

**Architecture:** Static typed operation adapters call the original server actions. A persistent command service merges draft fields, derives validation questions from the shared schemas, resolves actual record labels, and freezes a preview with an expiring revision and a state fingerprint. Confirmation atomically claims that command, rechecks authorization/state, executes once, and records a sanitized result. The LangChain model can prepare drafts and read data, but cannot approve or execute a command. The trusted chat approval UI or an exact server-resolved `confirm` message authorizes execution. Replays never repeat business actions.

**Tech stack:** Existing Next.js/React/Zod/Mongoose/LangChain/Vitest. No new dependencies or live production/provider tests.

## Decisions

- A write requires explicit confirmation of its exact preview. Asking for missing data and execution both happen in chat. This retains the original design's security policy without form handoffs.
- Missing required values are never guessed. Existing schema defaults remain defaults and are shown in preview; a partial update preserves current values after an authorized read.
- Passwords are collected only in dedicated password inputs in the chat command card. Sensitive outputs appear only in an ephemeral secure result panel, never model context, command payload history, logs or exports.
- Browser push and backup download have in-chat browser controls invoking the existing application boundary. Logout uses the existing session service and redirects only after successful signout.
- Any uncertain execution outcome is recorded and never automatically retried. Commands and transcripts remain owner/session-scoped and excluded from exports.
- Work in the existing `dev` checkout; preserve user changes. Leave implementation local for validation.

## Shared adapter interface

`src/server/assistant/operation-definition.ts` exports `OperationDefinition` and `defineOperation({ id, title, schema, execute?, mode?, secretFields?, readOnly?, resultHref?, browser? })`.

- `schema`: a Zod object with flat named fields (e.g. `projectId`, `itemId`, `userId`) around the existing shared contract. Preserve runtime refinements with safeExtend/merge as appropriate.
- `execute(input)`: uses parsed typed input and invokes exactly one existing server action/service, returning its existing `ActionResult<unknown>`.
- `mode`: `action` (default), `secure` (secret input/output), or `browser` (browser push/export).
- `secretFields`: top-level keys withheld from public draft/model state and supplied only to confirmation.
- `resultHref(input, data)`: optional trusted internal result destination, generated deterministically.
- `readOnly`: a genuine read/preview operation that may execute without mutation confirmation.
- `browser`: `push` or `export` for the actual in-chat browser controls.

Adapter owners must write failing tests first and run their focused tests. Do not edit shared core files, do not commit, and do not call live DB/provider actions.

## Tasks

- [x] 1. Typed operation helper and executable adapters for projects/sprints/items/planning; tests exercise real schemas and action argument translation.
- [x] 2. Executable adapters for work/QA/issues/dependencies/time; preserve existing permission/business checks and test positional/nested fields.
- [x] 3. Executable adapters for users/credentials/settings/calendar/notifications/session/browser workflows; never pass secrets to the model or store them in public drafts.
- [x] 4. Persistent command engine, authorized reference resolution and state snapshots. Test missing-data questions, draft merge, exact confirmation, cancellation, stale previews, identity, double submit/replay and uncertain outcomes.
- [x] 5. LangChain tools and guarded transport for drafting/confirming/cancelling actions. Keep current model reasoning-state support and read tools. Test a real multi-turn title-only project request through the conversation boundary.
- [x] 6. Chat command UI, secure inputs/results and browser controls. Remove read-only messaging and form handoffs for writes. Test clarification, confirmation, success, failure, cancel, replay prevention and credential handling.
- [x] 7. Independent review; full suite, lint, typecheck and production build (typecheck after build to avoid `.next/types` races). Update setup documentation to describe actual behavior and limitations.

## Review focus

- A model cannot bypass missing input, confirm a command or choose a different payload on approval.
- Credential-like fields and provider outputs cannot enter persisted public draft/history or model context.
- Resource changes invalidate a preview, and duplicate confirmations cannot duplicate a business write.
- Existing actions retain their transactions, permissions, audits, notifications and cache refreshes.
- Every registered Admin action has an executable or in-chat browser/secure adapter, not just a name in a manifest.

## Execution record

- Root cause confirmed: the previous prompt explicitly prohibited mutations and the only write-related tool generated navigation handoffs. No executable operation registry or command confirmation service existed.
- User reiterated that Admin must perform the full action in chat, collecting only missing inputs and then executing it. This supersedes the earlier milestone deferral.
- Three independent adapter/context/UI domains were implemented under the parallel-agent skill, with tests written and observed failing before each implementation. Source changes remain local; no commits, deployment, live provider calls or production DB writes were performed.
- Actual route/agent/command/project-adapter integration passes the complete title-only project conversation, retains answers/corrections, executes the original action once, returns its real affected-record link and refuses duplicate confirmations. Credential fixtures prove private values are absent from ordinary history/public command persistence and model inputs.
- The operation registry inventories every authenticated exported action (excluding login) and every original capability, requiring executable coverage or an in-chat browser/secure control. It also includes bounded notification listing and all six existing CSV exports; the original report buttons and chat downloads share pure CSV builders.
- Independent review findings were corrected by RED→GREEN regressions: user-supplied values are stored separately from hydrated state; target changes reload the right record (including proposal review); fresh sprint previews incorporate relevant calendar data and derived phases/work shifts; push controls enforce the approved direction; notification listing and CSV downloads are present; generic Responses schemas explicitly use strict:false; issue-number lookup and timer refresh snapshots are covered.
- Final approval checks and the original action/result persistence run in one shared MongoDB transaction. Existing planning wrappers reuse that session; failed returned actions abort the outer transaction and effects flush only after commit. Original business audits carry the assistant command ID through an isolated request context. Calendar checks use a consistent transaction snapshot; this preserves the existing application's committed-sprint calendar semantics rather than introducing a new global calendar lock.
- Expanded the bounded model budget to eight rounds/ten tools so a task can resolve project, sprint and assignee before drafting. Missing values use plain questions; conversational cancellation invalidates the draft. Successful action responses refresh server-rendered app state.
- Final verification after the last UI refresh change: `npm.cmd test` passed 123 files / 969 tests; `npm.cmd run lint`, `npm.cmd run build`, and the sequential `npm.cmd run typecheck` all exited 0. No review findings remain deferred.
- Verification uses controlled provider/database transports. Live model/database/browser validation is still required in the user's test environment before release. The original Vite tsconfig-paths deprecation warning remains unrelated to this implementation.
