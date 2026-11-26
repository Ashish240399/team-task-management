# Concurrent Task Timers Implementation Plan

> **For agentic workers:** Use Superpowers TDD and parallel agents with disjoint file ownership; integrate and review the whole branch before creating the PR.

**Goal:** Allow concurrent independent task timers with isolated pause/completion and complete visibility.

**Architecture:** Preserve the current TimeLog documents and work state machine. Query all active logs and target mutations by user and work item. Reuse existing authorization and planning transactions.

**Tech Stack:** Next.js 15, React 19, TypeScript, Mongoose, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-26-concurrent-task-timers-design.md`

## Global constraints

- Starting another task never pauses an existing timer.
- Each task records its own full elapsed time, including overlaps.
- No new dependencies or relaxed authorization/execution/QA rules.
- One active timer per user/item; ambiguous pause must not pick a task silently.
- Tests precede implementation; preserve evidence of RED and GREEN.

## Review focus

- Concurrent requests must not create duplicate active timers for the same user/item.
- Pausing or completing A must preserve B's timer, status and elapsed history.
- QA checks must use the named task and current submission.
- Cutoff and project deactivation must handle every matching active timer.
- Mobile timer lists and assistant commands must expose explicit item targets.

## Task 1: Server mutations and cutoff

Own `src/server/work.ts`, `src/server/models.ts`, `src/app/actions/work.ts`, cron and related service tests.

Interfaces: export `getRunningLogs(userId)`; retain `getRunningLog(userId, itemId?)`; pause/stop accept `(user, reason?, itemId?)`; action accepts `(reason?, itemId?)`. Start signatures retain their old confirm argument for compatibility but no longer switch timers.

- [x] Write and run failing tests for parallel starts and independent pause/completion, duplicates, QA scoping and cutoff.
- [x] Implement item-scoped mutations and all-log cutoff without changing other timers.
- [x] Run service and cron tests; report RED/GREEN evidence.

## Task 2: Client timer controls

Own work provider, timer bar, cards/actions and their tests, app layout and admin navigation.

Interfaces: provider `running: RunningTimers`; `RunningTimers = NonNullable<RunningTimer>[]`; pause remains reason first, with optional item ID second. Every rendered timer passes its own item ID.

- [x] Write and run failing tests for two visible timers and isolated controls.
- [x] Remove switch UI, show all active timers, and expose admin My work.
- [x] Run component tests; report RED/GREEN evidence.

## Task 3: Queries and live dashboard

Own queries, running-timer tests, LiveNow and associated tests.

Interfaces: export `runningTimers(user): Promise<RunningTimers>` and preserve legacy `runningTimer(user)` where required. Dashboard current work becomes a collection.

- [x] Write and run failing tests for multiple results, task-specific history and dashboard visibility.
- [x] Query every timer and sum independent live time; render all current tasks.
- [x] Run query/dashboard tests; report RED/GREEN evidence.

## Task 4: Assistant and integration

Own assistant timer adapters/context/tests, manual/corrected time validation, README and whole-branch verification.

- [x] Write and run failing tests removing obsolete switch requirements and adding item-targeted pause.
- [x] Implement the minimal assistant changes while retaining command confirmation and stale-state checks.
- [x] Verify failing manual-entry/correction regressions, then scope overlap validation to the same user/item while preserving duplicate prevention.
- [x] Review interfaces and all diffs; run full test suite, typecheck, lint and build.
- [x] Request an independent whole-branch review; fix material findings through TDD.
- [ ] Commit, push the feature branch and create a PR targeting `dev`; do not merge.

## Verification record

- UI: seven concurrent-timer/navigation regressions failed before implementation; scoped tests passed after implementation. A real-provider completion regression then failed because the selected timer stayed visible, and passed after scoped removal.
- Server: concurrent start, targeted mutations and cutoff regressions failed first. Additional shared-task and shared-QA regressions failed before their respective fixes. Developer and administrator pickup cases pass.
- Queries: plural results and dashboard regressions failed first; cutoff accounting and an overnight administrator visibility regression failed before fixes.
- Assistant: five regressions failed before plural fingerprints, targeted pause and removal of switch requirements; all 364 scoped tests passed afterward.
- Manual/corrected time: three cross-task overlap regressions failed before item-scoped validation; all 17 related tests passed afterward.
- Independent review found shared-QA closure, dashboard cutoff accounting and overlapping-report errors. All were reproduced and fixed. The timeline overlap finding was also fixed with a failing component regression. No review finding remains deferred.
- A disposable local MongoDB instance verified distinct-task concurrency, same-task duplicate rejection, separate-user timers and restart after pause. Production project work was not started for verification.
- Final verification: 159 test files / 1,672 tests passed; `npm run lint`, `npm run typecheck`, `npm run build` and `git diff --check` passed.
