# QA Issue Lists Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace single Pass/Fail QA with per-task issue lists (open → fixed → verified/reopened, not a bug) and a final `ready_for_prod` status.

**Architecture:** Pure rules in `src/lib/domain/workflow.ts` (new status, `isFinished`) and `src/lib/domain/issues.ts` (issue transitions, counts, gates); a Mongoose `Issue` collection with an append-only `events` history; server actions in `src/app/actions/issues.ts`; an `IssueSheet` component in the drawer plus a project Issues tab.

**Tech Stack:** Next.js 15, Mongoose, Zod, Vitest + Testing Library, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-11-21-qa-issue-lists-design.md`

## Global Constraints
- Task status `ready_for_prod`, label "Ready for prod"; finished = `done` | `ready_for_prod` everywhere.
- Issue statuses exactly: `open`, `fixed`, `verified`, `reopened`, `not_a_bug`. Unresolved = open|reopened. Awaiting retest = fixed.
- Severities: `low`, `medium`, `high`, `critical`; default `medium`. Issues numbered per task from 1.
- Comment required for: fixed, reopened, not_a_bug.
- QA can't act as QA on items they developed; admin can do everything.
- Text only (no attachments).

## Review Focus
- QA presses Finish testing while an issue is still `fixed` → refused: "Retest the fixed issues first (N waiting)".
- Developer presses Mark complete with an unresolved issue → refused: "Fix the open issues first (N left)".
- Developer tries to verify their own fix → refused (only QA/admin verify).
- Regression logged on a Ready-for-prod task → task back to QA Failed, developer notified.
- Task with no issues logged in the round → Finish testing makes it Ready for prod.

---

### Task 1: Ready-for-prod status (pure)
**Files:** Modify `src/lib/domain/workflow.ts`, `src/lib/domain/workflow.test.ts`
**Produces:** `STATUSES` gains `"ready_for_prod"`; `STATUS_LABEL.ready_for_prod = "Ready for prod"`; `FINISHED: Status[]`; `isFinished(s: Status): boolean`; actions `qaPass` (in_qa → ready_for_prod), `qaFail` (in_qa → qa_failed), `regression` (ready_for_prod → qa_failed); `deriveParentStatus`: all children finished → `ready_for_prod` if any child is, else `done`.
- [ ] Tests for each of the above (red) → implement → green → commit.

### Task 2: Issue rules (pure)
**Files:** Create `src/lib/domain/issues.ts`, `src/lib/domain/issues.test.ts`
**Produces:**
- `ISSUE_STATUSES`, `IssueStatus`, `ISSUE_LABEL`, `SEVERITIES`, `Severity`
- `issueTransition(status: IssueStatus, action: "fix"|"verify"|"reopen"|"notABug", who: { isDev: boolean; isQa: boolean }, comment?: string): { ok: true; status: IssueStatus } | { ok: false; error: string }` — fix: open|reopened → fixed (dev); verify: fixed → verified (qa); reopen: fixed|verified → reopened (qa); notABug: open|reopened|fixed → not_a_bug (qa).
- `issueCounts(statuses: IssueStatus[]): { total; open; reopened; fixed; verified; notABug; unresolved; awaitingRetest }`
- `finishTestingGate(statuses): { ok: true; clean: boolean } | { ok: false; error: string }`
- `resubmitGate(statuses): { ok: true } | { ok: false; error: string }`
- `fixSummary(issues: { number; title; status; lastFixComment?: string }[]): string` — lines "#n title — comment" for fixed issues.
- `failSummary(issues: { number; title; status }[]): string` — "#n title" for unresolved, "; "-joined.
- [ ] Tests incl. the Review Focus gates and messages (red) → implement → green → commit.

### Task 3: Server
**Files:** Modify `src/server/models.ts` (+`Issue`), `src/server/work.ts`, `src/server/queries.ts`, `src/server/insights.ts`, `src/server/planning.ts`, `src/lib/domain/projection.ts`, `src/lib/domain/metrics.ts`, `src/lib/domain/change-request.ts`, `src/components/projects/tree.ts`; Create `src/app/actions/issues.ts`; Modify `src/app/actions/work.ts`.
- `Issue` model: `workItemId, projectId, number, title, description, severity, status, createdBy, events[{ kind: "status"|"comment", status?, by, at, comment }]`, unique `(workItemId, number)`.
- Actions: `createIssueAction(itemId, { title, description, severity })` (QA in_qa or ready_for_prod→regression); `issueAction(issueId, action, comment?)`; `issueCommentAction(issueId, comment)`; `finishTestingAction(itemId)` replaces pass/fail (uses `finishTestingGate`, records submission qa result/ reason via `failSummary`); `completeWork` uses `resubmitGate`.
- Every "done" meaning finished → `isFinished`/`FINISHED` (DB queries use `$nin: FINISHED`).
- Queries: `ItemRow.issues: { unresolved: number; awaitingRetest: number; total: number }`; `itemDetail.issues` (serialized with events); `projectIssues(projectId)`; report QA loop issue counts.
- [ ] `npx tsc --noEmit` clean; full tests green; commit.

### Task 4: UI
**Files:** Create `src/components/work/issue-sheet.tsx`, `src/components/projects/project-issues.tsx`; Modify item-actions(-logic), work-provider, item-drawer, item-card, project-view, project-board, badges, qa page.
- `availableActions` for testing: `["logIssue", "finishTesting", pause|resumeQa]` replacing pass/fail (update tests first).
- IssueSheet: counts header, table rows, expand for description + history, role buttons, "Log issue" dialog.
- Badges: "N open issues" on cards/rows; Ready for prod badge style; board Done column titled "Ready for prod / Done".
- Project **Issues** tab with status filter + CSV.
- [ ] Component test `issue-sheet.test.tsx`: counts header text, Fix needs comment, Verify hidden for developer. Lint, typecheck, build; commit.

### Task 5: Ship
- [ ] Push → dev → main; confirm production READY.
