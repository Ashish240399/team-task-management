# Project Sprints Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Show which sprint owns each task and subtask, enforce a 10-working-day delivery cycle, plan development dates, and protect developers' assignments.

**Architecture:** Extend the existing WorkItem model with required sprint membership and development dates; add a Sprint model and pure calendar/roll-up rules. Keep the existing timers, QA, change requests, and forecasting, adding shared server validation and visibility checks. Make sprint identity visible in all work views.

**Tech Stack:** Next.js 15, React 19, TypeScript, Mongoose, Zod, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-24-project-sprints-design.md`

## Global Constraints

- Sprint: 10 working days; six development, three QA/bug fixing, one deployment.
- No new dependencies. No migration or compatibility UI for dummy tasks outside sprints.
- Personal leave affects capacity, not the shared sprint calendar.
- Admins manage schedules; developers access their own assignments; project QA retains testing access.
- Do not execute a destructive database reset as part of implementation or tests.
- User delegated routine implementation decisions and requested continued implementation; work in the provided checkout and leave changes reviewable without merging or pushing.

## Review Focus

- A holiday or year boundary must not shorten or shift the stored 6/3/1 sprint split.
- Direct server calls must not expose another developer's details, comments, issues, reports, or hidden child data.
- All task creation paths, including change requests and dependency conversion, must require a sprint in the same project.
- Moving a task or changing project/sprint dates must not strand child schedules outside development.
- Empty sprints, unplanned proposals, and partial developer trees must remain useful and truthful.

---

### Task 1: Sprint calendar and planning domain

**Files:** Create `src/lib/domain/sprints.ts`, `src/lib/domain/sprints.test.ts`; modify `src/lib/domain/projection.ts`, its tests, and `src/lib/validation.ts`.

**Interfaces:** Produce `buildSprintDates(startDate, workDays, holidays): string[]`, `sprintPhases(workingDates)`, `sprintPhase(workingDates, today)`, `developmentRangeError(dates, range)`, and `rollupSchedule(items)`. Extend `PItem` with optional plannedStartDate/plannedFinishDate and developmentDeadline.

- [x] Write calendar tests with literal expected dates for 30 Nov–11 Dec 2026, a shared holiday, invalid starts, and year rollover. Test inclusive phase transitions, reversed/out-of-window/non-working endpoints, and approved-only complete roll-ups.
- [x] Run `npx vitest run src/lib/domain/sprints.test.ts`; observe missing feature failures.
- [x] Implement pure helpers using existing date-only capacity utilities. Add Zod sprint input and optional schedule fields; require sprint membership at server/model boundaries so existing unrelated input tests remain meaningful.
- [x] Add a failing forecast test proving planned start prevents early scheduling and development deadline exposes slippage; implement earliest-start support without hiding late forecasts.
- [x] Run `npx vitest run src/lib/domain/sprints.test.ts src/lib/domain/projection.test.ts` and record results.

### Task 2: Models, sprint actions, and hierarchy enforcement

**Files:** Modify `src/server/models.ts`, `src/app/actions/items.ts`, `src/app/actions/planning.ts`, `src/app/actions/admin.ts`, `src/app/actions/projects.ts`; create `src/server/sprints.ts`, `src/app/actions/sprints.ts`, action/domain tests; extend `src/lib/domain/change-request.ts`.

**Interfaces:** Produce shared `validateItemSchedule(projectId, input, parent?)`, `projectSprints(projectId)`, and `saveSprintAction(projectId, input, sprintId?)`. All task additions consume sprintId; subtasks inherit parent membership; proposal approval accepts a development range.

- [x] Write failing action tests for sprint creation/edit, overlap and project bounds, foreign sprint/parent rejection, missing sprint, inherited membership, estimate capacity, invalid moves, and blocked project date edits.
- [x] Run focused tests and confirm expected failures before implementation.
- [x] Add required model fields, calendar snapshots, server validation and audit/refresh. Update every task creation path, Remaining work, proposals, task moves, and change-request validation before writes.
- [x] Run focused actions and domain tests, then `npm test`; record results and resolve integration fixtures affected by new required membership.

### Task 3: Server visibility and sprint read models

**Files:** Modify `src/lib/domain/permissions.ts`, `src/server/work.ts`, `src/server/queries.ts`, `src/server/insights.ts`, `src/server/issues.ts`, relevant comment/dependency actions and tests.

**Interfaces:** Produce `canViewItem(actor, item)` and shared item visibility filters. Extend ItemRow with sprintId/sprintName/planned dates, and project/item detail with sprint summaries and calendar configuration.

- [x] Write failing permissions and read/action tests proving developer A cannot access B through direct detail/comments/issues or report payloads; preserve admin and assigned-project QA access.
- [x] Run focused tests, observe failures, then implement centralized authorization and filter all affected payloads. Return minimal parent grouping context for visible orphan subtasks, not hidden parent data. Restrict requester suggestions and changes/baselines for developers.
- [x] Add failing read-model tests for sprint identity and approved-child schedule roll-up; enrich rows and return project sprints with stored phase dates.
- [x] Run focused tests and `npm test`; record results.

### Task 4: Sprint views, filters, and schedule forms

**Files:** Create `src/components/projects/sprint-form.tsx`, `src/components/projects/project-sprints.tsx`, `src/components/projects/sprint-fields.tsx`, `src/components/sprint-badge.tsx`, component tests; modify project-view, item-form, change-request-dialog, item-detail, approvals-view, dependency-list, item-card, project-board, project-timeline, tree, and report components.

**Interfaces:** Consume sprint read models and shared calendar helpers from Tasks 1–3. SprintFields accepts sprint choices/inherited selection and development range. ProjectSprints groups visible items by sprint and displays fixed phases and leaf progress.

- [x] Write component tests for visible sprint names and tasks, empty sprint creation guidance, 6/3/1 preview, selection and inherited sprint, bounded date input, and filters excluding other sprints.
- [x] Run focused component tests and observe failures before adding components.
- [x] Build responsive accessible sprint cards and forms; default project tab to Sprints. Add sprint filters for list/board/timeline, sprint badges on rows/cards/details, and date entry in all relevant workflows, including approvals and dependency conversion.
- [x] Show planned ranges separately from projected ranges, incomplete plans and capacity/forecast risks. Keep QA/DevOps phase display separate from development input.
- [x] Run component tests, `npm run typecheck`, and `npm test`; record results.

### Task 5: Reviewable dummy-data reset

**Files:** Create `scripts/reset-project-data.ts`, `src/lib/domain/reset-project-data.ts`, domain tests; modify package.json and README.md.

**Interfaces:** Produce `resetProjectData(database, execute): Promise<counts>` using an explicit collection allowlist. CLI defaults to dry run; `--confirm-reset-project-data` enables clearing only listed work collections.

- [x] Write failing tests proving dry run never deletes, explicit execution deletes only work collections, and users/settings/sessions/holidays/audit history are preserved.
- [x] Run focused tests to observe failures; implement reset helper and credential-safe CLI output, document exact commands and retained data.
- [x] Run focused reset tests; do not run destructive reset against configured database.

### Task 6: Final verification and independent review

**Files:** Update README.md, spec/plan status, and this plan's execution ledger.

**Interfaces:** All earlier tasks integrated; no new product behavior.

- [x] Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, and `git diff --check`; inspect every result.
- [x] Use the requesting-code-review skill for a fresh whole-change review against the spec and Review Focus. Fix significant findings with failing regression tests first.
- [x] Record verified results and remaining limitations; leave the feature reviewable in the user's checkout without executing the reset, merging, or pushing.

## Delivery verification and decisions

Implemented in the provided `dev` checkout; changes remain uncommitted for review. No merge, push, database reset, or dependency installation was performed. The installed skill task-start script could not execute its task-brief helper (permission denied); the plan and task tests were executed directly and progress recorded in the plan workspace.

The final independent review identified authorization, first-split scope, forecast occupancy, and concurrent-write issues. Regression tests reproduced those failures before fixes. Plan writes now acquire a shared project write lock inside MongoDB Atlas transactions, using the installed Mongoose transactionAsyncLocalStorage support; external push effects run after commit. Task/sprint moves require explicit confirmation of any development-date shift. General task input permits inherited sprint membership, while server and database boundaries enforce it.

Verification: `npm test` passed **451 tests across 77 files**; `npm run typecheck`, `npm run lint`, `npm run build`, and `git diff --check` passed. Existing Vite plugin/performance notices remain unchanged. No live MongoDB transaction/reset or device-level browser session was exercised; all database transports were isolated in automated tests and the production build succeeded.
