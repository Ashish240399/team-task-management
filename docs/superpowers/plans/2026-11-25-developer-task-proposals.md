# Developer task proposals implementation plan

> **For agentic workers:** Use superpowers:executing-plans for inline implementation with a final independent review.

**Goal:** Let developers create tasks for admin approval in their assigned projects.
**Architecture:** Reuse WorkItem proposal records, project planning transactions, existing approval controls and sprint validation. A developer proposes work assigned to themselves; only an admin can commit it to the plan.
**Tech stack:** Next.js, TypeScript, React, Mongoose, Vitest.
**Spec:** This plan records the user's follow-up to TASK-028 and extends `../specs/2026-11-25-admin-qa-workflow-design.md`.

## Global constraints

- Continue in TASK-028's isolated worktree and update PR #3 against `dev`.
- Preserve admin direct creation and the existing subtask approval flow.
- QA-only users cannot create tasks. Developers can propose only in their own live projects, within a project sprint, assigned to themselves.
- Pending tasks cannot run timers, be completed, spawn executable subtasks or affect capacity/progress/baselines/timelines. QA is required on developer-created tasks.
- Approval rechecks project membership, developer role, sprint dates and capacity. Admin can edit title, description, estimate and dates; rejection requires a reason and notifies the proposer.

## Review focus

- Forged inputs cannot self-approve or assign another developer.
- Membership, role and project status changes between proposal and approval are revalidated.
- Parentless task proposals do not crash the Approvals page or item detail.
- Existing subtask scope-impact and remainder safeguards remain intact.
- Pending parent tasks cannot be used to create approved children or inflate committed planning totals.

### Task 1: Proposal and approval actions

**Files:** `src/lib/validation.ts`, `src/app/actions/items.ts`, new `src/app/actions/task-proposals.test.ts`, `src/server/proposals.ts`, proposal query and assistant adapters/tests.

- [x] Write and run failing tests for developer proposals, QA/nonmember/forged-input rejection, admin approval/rejection, role changes and pending-parent safeguards.
- [x] Add a strict task proposal contract and action; bind assignment, project/type/proposed state, QA requirement and audit attribution on the server.
- [x] Extend existing approval logic to parentless tasks without changing subtask impact checks; reuse live schedule validation and existing notifications.
- [x] Make approval queries tolerate parentless proposals and register the new action in the assistant inventory.
- [x] Run focused action tests.

### Task 2: Creation and review UI

**Files:** proposal forms/tests, new task-proposal dialog, project view/tests, approvals view/tests and pending-task item controls.

- [x] Test developer creation entry, QA exclusion and task proposal form submission.
- [x] Reuse proposal fields with task/sprint targets, expose creation in the project header and sprint cards, and label the action as requiring approval.
- [x] Display task and subtask proposals together in Approvals with project/sprint context; keep estimate/date editing and rejection reasons.
- [x] Run focused UI tests.

### Task 3: Verify and update PR

- [x] Run full tests, typecheck and production build with lint; resolve regressions. Final verification: 132 files / 1,382 tests passed; production build passed lint and type validation and generated all routes. Standalone typecheck passed during implementation. No deployed browser or live database test was run.
- [x] Obtain independent review and fix material findings with tests. Review found that proposed root tasks leaked into committed timeline bars/ranges. A failing regression reproduced it; proposed roots are now excluded. An additional failing regression verified that a direct proposal request could disable QA; the strict contract now rejects that field and the server always requires QA. Both pass after the fixes (17 focused tests).
- [x] Commit and push the implementation (`eb4598c`), update [PR #3](https://github.com/Ashish240399/team-task-management/pull/3) against `dev`, and record verification in TASK-028's registry. Worktree remains available for review; PR is not merged.
