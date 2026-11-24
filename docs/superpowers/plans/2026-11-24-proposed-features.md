# Proposed Features Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Implement PF-001, PF-002, and PF-003 with regression tests, then push the verified result to dev and main.

**Architecture:** Keep domain rules pure and enforce them in existing server actions. Share proposal review UI between Approvals and item details. Synchronize notification read state with the bell immediately after persistence.

**Tech Stack:** Next.js 15, React 19, TypeScript, Mongoose transactions, Vitest, Testing Library.

**Spec:** `docs/TeamTrack-Proposed-Features.md`.

## Global Constraints

- Write tests and observe the intended failures before changing production code.
- Preserve existing permissions, branch, QA, capacity, sprint calendar, and planning transaction rules.
- Do not modify live database data or store database credentials in source.
- Work in the supplied dev checkout and preserve the existing proposed-features document.
- Commit and push dev first; fast-forward main only after verification. Never force push.

## Implementation decisions

- Scope approval itself is the audited change decision; save a new baseline for Active projects while retaining old versions. Preserve the original task plan and original developer request as immutable snapshots on the proposal.
- Admins can edit title, description, hours, and dates in the shared review. Rejecting retains a decision record instead of erasing the request.
- Sprint eligibility is date based and requires Active project status; no manual start button unless requested. The task's own planned start is informational for this change.
- Project status changes away from Active pause running timers; stopping existing timers remains available.
- Displaying the Notifications page marks only that rendered set as read. New arrivals remain unread until displayed.

## Review Focus

- Two approvals against the same parent must recompute impact in the planning transaction, not trust a client preview.
- First-subtask splitting must preserve Remaining work without double counting the parent.
- Pending/rejected proposals must never contribute committed effort or enable work.
- Notification read failures and an arriving notification must not incorrectly clear the badge.
- Timezone midnight, stale UI, QA, manual entries, corrections, and admin overrides must respect execution eligibility.

### Task 1: Notification read synchronization (PF-002)

**Files:** `src/app/actions/notifications.ts`, `src/components/pages/notifications-view.tsx`, `src/components/shell/app-shell.tsx`; new tests alongside actions and notification view.

**Interfaces:** `markReadAction(ids?: string | string[])` returns authoritative unread count; a browser event carries that count to the bell.

- [x] Write failing tests for displayed-only reads, ownership, immediate badge updates, and failure reporting.
- [x] Run focused tests and confirm failures identify missing read behavior.
- [x] Implement batch reads, await persistence before navigation, and synchronize the badge.
- [x] Run focused tests and the full suite; commit the task.

### Task 2: Proposal estimates and explicit scope approval (PF-001)

**Files:** `src/lib/domain/proposals.ts` and tests; validation/model fields; `src/app/actions/items.ts`; `src/server/insights.ts`, `src/server/queries.ts`, `src/server/baseline.ts`; shared proposal form/review components and their consumers.

**Interfaces:** `proposalImpact(parent, approvedChildren, candidate)` derives current/resulting hours and dates with a required scope-change flag. Approval accepts a final review object and compares server-computed impact before saving.

- [x] Test scope calculations, first split, cumulative siblings, immutable requests, explicit confirmation/reason, rejection history, and validation rollback.
- [x] Observe domain/action/UI failures before implementing the affected behavior.
- [x] Add developer fields and shared admin review with an impact preview and explicit scope acknowledgement.
- [x] Preserve request/decision/baseline history; revalidate final capacity and dates inside the existing planning transaction.
- [x] Run focused tests and the full suite; commit the task.

### Task 3: Execution eligibility (PF-003)

**Files:** `src/lib/domain/execution.ts` and tests; `src/server/execution.ts` and tests; existing work/time/project actions; query rows and work controls.

**Interfaces:** `executionBlock(project, sprint, today, isProposed)` returns a user-facing reason or null. Server helpers load current project/sprint/settings, check ownership, and validate live work or historical entry dates.

- [x] Write failing tests for all project states, future starts, timezone boundaries, missing/foreign sprint, and direct action bypasses.
- [x] Observe intended failures, implement the shared gate, and apply it before any mutations in start/resume/submit/QA/override/manual/correction paths.
- [x] Add the same block reason to UI controls and retain safe timer stopping.
- [x] Preserve existing sprint creation bounds/defaults; verify their regression tests.
- [x] Run focused tests and the full suite; commit the task.

### Task 4: Review, documentation, and deployment

- [x] Review the complete change against all three proposals and their acceptance criteria.
- [x] Fix important review findings through RED/GREEN tests.
- [x] Run full tests, lint, typecheck, production build, and whitespace checks.
- [x] Update proposal statuses and record test evidence and material limitations.
Release procedure: push dev, then main, and verify the Vercel status on the release commit. The final deployment link is reported in the delivery message.

## Progress and decisions

- Initial checkout: dev at 3a47262, with only the requested untracked proposal document. No dependency installation needed.
- Execution: inline in the user's supplied checkout; existing installed dependencies and document are preserved.

- Baseline: 511 tests passed in 84 files. Notification task: 517 passed; proposal task: 527 passed. Combined implementation before review fixes: 554 passed.
- Independent review: six important findings, all addressed in a TDD fix pass. Focused tests recorded expected RED failures and subsequent GREEN results for each finding.
- Review decisions: historical corrections require Active status (reactivation is needed for closed projects); every approved proposal on an Active project saves a new baseline (more history versions, no replacement of old versions). Overlapping notification reads are explicitly serialized rather than relying on transport ordering.
- No minor findings were deferred. Live MongoDB transaction transports and device-level browser QA were not exercised; tests isolate database transports. Production data was not modified.
- Final tests: 566 passed in 96 files. Lint and typecheck passed. Production build and whitespace checks passed.
- Release branches: dev and main; both were refreshed and matched the starting commit before release. No force push is permitted.
