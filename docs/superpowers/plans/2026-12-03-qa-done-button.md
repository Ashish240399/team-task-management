# QA Done Button Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** QA's Verify becomes **Done**; marking the last outstanding issue Done auto-passes the QA round; the task header's Finish testing becomes **Done** (nothing open) or **Send back to developer** (issues open).

**Architecture:** Reuse `finishTesting` (src/server/work.ts) as the single round-ending routine. `actOnIssue` calls it after a `verify` when nothing remains. `availableActions` gets issue counts to pick which header button to show; both header buttons call the existing `finishTesting` client flow.

**Tech Stack:** Next.js App Router, TypeScript, Mongoose, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-03-qa-done-button-design.md`

## Global Constraints
- Stored issue status values do not change (`verified` stays); only `ISSUE_LABEL.verified` becomes `"Done"`.
- Button copy exactly: issue button `Done`; header buttons `Done` and `Send back to developer`.
- QA timer must be running for every QA action (unchanged); you cannot mark your own fix Done (unchanged).
- Run `npm test`, `npm run typecheck`, `npm run lint` before the final commit.

## Review Focus
- Marking Done while other issues are still `fixed` (awaiting retest) must NOT pass the task. → Task 1 test.
- Marking Done on a task that isn't `in_qa` (e.g. regression flow on ready_for_prod) must not call finishTesting. → Task 1 test.
- When only retests remain (no unresolved, some fixed), header shows neither Done nor Send back. → Task 2 test.
- List cards that don't pass issue counts (project view) must keep working (counts optional, default 0). → Task 2 test.
- Not-a-bug on the last issue does not auto-pass; QA uses header Done. → covered by Task 1 "only verify" test.

---

### Task 1: Server — label + auto-pass on Done

**Files:**
- Modify: `src/lib/domain/issues.ts` (label, QA error text)
- Modify: `src/server/issues.ts` (`actOnIssue`)
- Test: `src/server/issues-qa.test.ts`, `src/lib/domain/issues.test.ts`, `src/server/assistant/report-download.test.ts` (CSV label "Verified" → "Done")

**Interfaces:**
- Consumes: `finishTesting(user, itemId): Promise<{ clean: boolean }>` from `./work`; `finishTestingGate` from domain.
- Produces: `actOnIssue(...)` now returns `Promise<{ passed: boolean }>`; `issueAction` server action passes it through as `data`.

- [ ] **Step 1: Failing tests** in `issues-qa.test.ts` (add `finish: vi.fn()` to mocks, `finishTesting: m.finish` to the `./work` mock, and `Issue.find` returning `{ lean: async () => m.statuses.map(status => ({ status })) }` in the models mock):
  - `"Done on the last outstanding issue passes the task"` — setup in_qa, statuses after save `["verified"]` → `m.finish` called with `(qa, item.id)` and result `{ passed: true }`.
  - `"Done leaves the task in QA while other fixes await retest"` — statuses `["verified","fixed"]` → `m.finish` not called, `{ passed: false }`.
  - `"Done leaves the task in QA while issues are open"` — statuses `["verified","open"]` → not called.
  - `"Not a bug never auto-passes"` — action notABug, statuses `["not_a_bug"]` → not called.
  - `"Done outside in_qa doesn't finish a round"` — item status ready_for_prod → not called.
  - Update the BUG-39 test expectation `.resolves.toBeUndefined()` → `.resolves.toEqual({ passed: false })` (or matching value).
  - In `issues.test.ts` the ISSUE_LABEL assertion expects `verified: "Done"`.
- [ ] **Step 2:** `npx vitest run src/server/issues-qa.test.ts src/lib/domain/issues.test.ts` → FAIL.
- [ ] **Step 3: Implement.** `ISSUE_LABEL.verified = "Done"`; verify error "Only QA can mark an issue done."; BUG-39 message "Someone else has to mark your fix done.". In `actOnIssue`, after save/activity/audit: if `action === "verify" && item.status === "in_qa"`, load `Issue.find({ workItemId: item._id }, { status: 1 }).lean()`, and if `finishTestingGate(statuses).ok && .clean` → `await finishTesting(user, item.id)` and return `{ passed: true }`; else return `{ passed: false }`. Update `src/app/actions/issues.ts` `issueAction` to return the value via `done(...)`.
- [ ] **Step 4:** rerun the tests above + `report-download.test.ts` (update "Verified" → "Done" in the expected CSV) → PASS.
- [ ] **Step 5: Commit** `feat: QA Done on last issue passes the task`.

### Task 2: Header buttons — Done / Send back to developer

**Files:**
- Modify: `src/components/work/item-actions-logic.ts`, `src/components/work/item-actions.tsx`, `src/components/work/item-detail.tsx` (pass counts), `src/components/work/item-card.tsx` (pass `item.issues`), `src/components/work/work-provider.tsx` (toast + dialog copy)
- Test: `src/components/work/item-actions-logic.test.ts`, `src/components/work/item-actions.test.tsx`

**Interfaces:**
- Produces: `ItemActionKind` drops `"finishTesting"`, adds `"qaDone" | "sendBack"`. `availableActions(item, can, runningHere, issues?: { unresolved: number; awaitingRetest: number })`. `ItemActions` props gain optional `issues` of the same shape.

- [ ] **Step 1: Failing tests** in `item-actions-logic.test.ts` (recordQa, in_qa, runningHere true):
  - no counts → `["logIssue","qaDone","pause"]`
  - `{unresolved:0, awaitingRetest:0}` → `["logIssue","qaDone","pause"]`
  - `{unresolved:2, awaitingRetest:0}` → `["logIssue","sendBack","pause"]`
  - `{unresolved:0, awaitingRetest:1}` → `["logIssue","pause"]`
  - Replace the old "finishes testing" expectation. In `item-actions.test.tsx`, any "Finish testing" lookups become "Done" / "Send back to developer".
- [ ] **Step 2:** `npx vitest run src/components/work/item-actions-logic.test.ts src/components/work/item-actions.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** Logic per the tests (unresolved>0 wins over awaitingRetest). In `ItemActions`, `qaDone` renders success-styled `<CheckCheck />Done`, `sendBack` renders outline `<RotateCcw />Send back to developer`; both call `w.finishTesting(item.id)` with busy key `finish:${id}`. Detail page passes `issueCounts(d.issues.map(i => i.status))`; item-card passes `item.issues` when present. In work-provider, fail toast becomes "Sent back to the developer with the issues"; the confirm dialog title/button text becomes "Send back to developer".
- [ ] **Step 4:** rerun → PASS.
- [ ] **Step 5: Commit** `feat: replace Finish testing with Done / Send back to developer`.

### Task 3: Issue sheet + Assistant copy

**Files:**
- Modify: `src/components/work/issue-sheet.tsx` (Verify button → Done), `src/components/work/item-detail.tsx` (toast), `src/server/assistant/operations-work.ts` + `capabilities.ts` (labels)
- Test: `src/components/work/issue-sheet.test.tsx`

- [ ] **Step 1:** In `issue-sheet.test.tsx` change every `name: "Verify"` / `/Verify/` to `"Done"`; run → FAIL.
- [ ] **Step 2: Implement.** Button text `Done`. `onAction` toast for verify: `(r) => r?.passed ? "Done — task is Ready for prod ✅" : "Done ✅"` (go() already accepts a function message). Assistant: operation title "Finish QA (Done / Send back to developer)", capability label "Finish QA (Done / Send back)", issue action description mentions verify = Done.
- [ ] **Step 3:** `npm test && npm run typecheck && npm run lint` → all PASS (fix any remaining tests asserting old copy).
- [ ] **Step 4: Commit** `feat: rename Verify to Done in the issue sheet and Assistant`.

### Task 4: QA logs extra issues after sending back

**Files:**
- Modify: `src/lib/domain/issues.ts` (new pure helper), `src/server/issues.ts` (`createIssue`), `src/server/queries.ts:518` (`can.logIssue`)
- Test: `src/lib/domain/issues.test.ts`, `src/server/issues-qa.test.ts`

**Interfaces:**
- Produces: `canLogAfterSendBack(item: { status: string; qaCycles: number }): boolean` in `src/lib/domain/issues.ts` — true when `status === "qa_failed"`, or `qaCycles > 0 && ["in_progress","paused","partial"].includes(status)`.

- [ ] **Step 1: Failing tests.**
  - `issues.test.ts`: `canLogAfterSendBack` true for `{qa_failed,0}`, `{in_progress,1}`, `{paused,1}`, `{partial,1}`; false for `{in_progress,0}`, `{in_qa,1}`, `{ready_for_qa,1}`, `{done,1}`.
  - `issues-qa.test.ts` (add `Issue.findOne`/`Issue.create` to the models mock as needed):
    - `"the tester can log an extra issue on a task they sent back"` — item `qa_failed`, `qaUserId` = qa → resolves; `m.timer` NOT called; `m.setStatus` not called; `m.notify` called with the assignee.
    - `"another QA can't log on a task someone else sent back"` — `qaUserId` = other id → rejects.
    - `"can't log on a first-time in-progress task"` — `in_progress`, `qaCycles: 0` → rejects with existing "Log issues while testing" message.
- [ ] **Step 2:** run both test files → FAIL.
- [ ] **Step 3: Implement.** In `createIssue`, compute `const sentBack = canLogAfterSendBack(item)`. Allowed statuses become `in_qa`, `ready_for_prod`, or `sentBack`. When `sentBack`: require `user.isAdmin || item.qaUserId?.equals(user.id)` (error "Only the person who tested this task can add issues to it.") and skip `assertActiveQaTimer`; otherwise behaviour unchanged. Notification text for sentBack: `Another issue on “${title}”: #${n} ${title}` (type `issue`). In `queries.ts`, `logIssue` = existing condition `|| (!row.executionBlockedReason && canLogAfterSendBack(item) && canQaItem(user, qaSubj) && (user.isAdmin || item.qaUserId?.toString() === user.id))`. Confirm the issue sheet shows its "Log issue" button from `can.logIssue` alone (it does today: `issue-sheet.tsx:54`).
- [ ] **Step 4:** rerun → PASS; then `npm test && npm run typecheck && npm run lint`.
- [ ] **Step 5: Commit** `feat: QA can log extra issues after sending a task back`.
