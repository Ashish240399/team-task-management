# Admin deletion and QA workflow implementation plan

> **For agentic workers:** Use superpowers:executing-plans for inline implementation and a final independent review. Track completion here.

**Goal:** Correct original-scope sprint entry, developer assignment, QA visibility and admin deletion.
**Architecture:** Reuse shared domain permissions, schedule validation and planning transactions; expose destructive actions through explicit confirmation dialogs.
**Tech stack:** Next.js, React, TypeScript, Mongoose, Vitest.
**Spec:** `docs/superpowers/specs/2026-11-25-admin-qa-workflow-design.md`

## Global constraints

- No dependency or schema changes. Preserve unrelated projects and identities.
- Admin-only structural mutations; project membership required for QA.
- Keep developer/QA self-testing restrictions.
- PR targets `dev`; do not merge.

## Review focus

- Legacy assignments to QA-only users cannot grant development permissions.
- Every creation route, including change requests and proposal approval, rejects QA-only assignees.
- Deleting populated sprints does not strand subtasks or timers.
- Surviving tasks lose deleted blockers and stale provider links.
- QA can read unsubmitted work but cannot change its development status.

### Task 1: Scope and QA permissions

**Files:** domain permissions/origin, server item-access/work/sprints, item actions, item/change-request forms, project view and their tests.

- [x] Add regression tests for original PRD work on active projects, developer-only assignments and QA-only work restrictions; run and observe failures.
- [x] Implement shared development role rules; preserve QA visibility, validate every assignment boundary and filter task selectors.
- [x] Add direct Add task controls to active projects/sprints with Original (PRD) default.
- [x] Require a live QA timer for the current task/submission for issues and results; preserve developer fix and QA retest loop.
- [x] Run focused tests and record results: 366 tests passed before final timer edge-case additions.

### Task 2: Transactional admin deletion

**Files:** new server deletion helper and tests; project, sprint and item actions; project/sprint/item controls and confirmation tests.

- [x] Add failing regressions for admin-only project, populated sprint and logged task deletion, including child and related-record cleanup.
- [x] Implement shared cleanup inside existing planning transactions, retain audit snapshots, recompute surviving parents.
- [x] Expose accessible confirmation controls with accurate cascade descriptions; navigate away after deletion.
- [x] Run focused tests and record results: included in the 366-test focused pass and 1,232-test full pass.

### Task 3: Verify and deliver

- [x] Run full tests, lint, typecheck and build; inspect failures and fix regressions. After rebasing onto latest `dev` (`95ab09b`), 129 files / 1,357 tests passed. TypeScript passed. Production build passed its lint/type checks and generated routes successfully.
- [x] Obtain independent branch review and resolve material findings with regression tests. Proposed-only deletion preserves its executable parent; an emptied active parent can be replanned; fixes require developer rework before QA retests a new submission. All three regressions failed before the fixes and passed afterward. A server-level full QA cycle test also passed.
- [x] Commit, push task branch and create a PR against `dev`: [PR #3](https://github.com/Ashish240399/team-task-management/pull/3). TASK-028 is in review; its worktree is preserved for follow-up.

## Review decisions

- QA visibility remains unchanged, per the user's clarification. Only actions depend on development submission and the testing timer.
- Existing historical baseline references are preserved when deleting individual work, since they describe prior plans. Project deletion removes that project's baselines too.
- The review deferred concurrency behavior across unrelated timers and broad cosmetic/refactoring work as existing behavior outside this change. No minor findings remain.
