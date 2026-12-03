# QA "Done" flow — manual test guide

Branch: `claude/modest-darwin-nx0iqf` (built on top of `dev`).
Design: `docs/superpowers/specs/2026-12-03-qa-done-button-design.md`
Plan: `docs/superpowers/plans/2026-12-03-qa-done-button.md`

## What changed

| Before | Now |
|---|---|
| Issue button **Verify**, status **Verified** | Issue button **Done**, status **Done** (database value is still `verified`) |
| QA had to click **Finish testing** after verifying | Clicking **Done** on the last outstanding issue passes the task automatically: **Ready for prod**, QA timer closed, QA hours recorded, developer + admins notified |
| **Finish testing** button on the task | **Done** when there are no open issues · **Send back to developer** when issues are open · neither while any fix still waits for retest |
| QA could only log issues while testing (or on Ready for prod) | QA can also log **extra issues on a task they already sent back** (QA failed, or while the developer is reworking it) |

## Accounts you need
- A **developer** assigned to a task (e.g. `frontend1`).
- A **QA** user (e.g. Ramana).
- An **admin** (optional, for notifications).

Use a fresh task in an **Active** project/sprint for each scenario.

## Scenario 1 — No issues: QA passes with one click
1. Developer: Start → Mark complete (QA-ready) → task is **Ready for QA**.
2. QA: open the task → **Start QA**. Timer bar shows "Testing".
3. Expected header buttons: **Log issue**, **Done**, **Pause**. There is **no** "Finish testing".
4. Click **Done**.
5. Expected: toast "Ready for prod ✅", task status **Ready for prod**, QA timer bar gone, QA history shows a pass with QA hours. Developer and admin get "… is Ready for prod 🎉".

## Scenario 2 — Issues found: Send back to developer once
1. Developer submits; QA clicks **Start QA**.
2. QA logs 4 issues (**Log issue** ×4).
3. Expected header buttons: **Log issue**, **Send back to developer**, **Pause** (no Done).
4. Click **Send back to developer** → confirm dialog "Send submission #1 back to the developer?" → **Send back to developer**.
5. Expected: task **QA failed**, QA timer stopped, developer notified once with the list of open issues.

## Scenario 3 — QA finds 2 more after sending back
1. Continue from Scenario 2 (task is **QA failed**). Don't start a QA timer.
2. QA opens the task → **Issues** tab. Expected: a **Log issue** button is shown.
3. Log 2 more issues. Expected: toast "Issue #5 logged" / "#6"; task stays **QA failed**; developer gets "Another issue on …".
4. Developer clicks **Start rework** (task is now In progress). QA can still log another issue from the Issues tab.
5. Negative checks:
   - Log in as a **different QA** user → no Log issue button on that task (server also refuses: "Only the person who tested this task can add issues to it.").
   - A task that has **never** been through QA and is In progress → no Log issue button.

## Scenario 4 — Retest: Done on the last issue auto-passes
1. Developer marks all 6 issues **Mark fixed** (each asks "What did you change?"), then **Mark complete** to resubmit. (Resubmit is blocked while any issue is still open.)
2. QA: **Start QA** on submission #2.
3. Expected header buttons while fixes await retest: **Log issue**, **Pause** only (no Done / Send back).
4. Click **Done** on issues #1–#5. Each toast says "Done ✅"; the task stays **In QA**.
5. Click **Done** on issue #6. Expected: toast "Done — task is Ready for prod ✅", task **Ready for prod**, QA timer closed, QA history shows a pass for submission #2.

## Scenario 5 — Mixed outcomes
- Mark one fixed issue **Reopen** (with a reason) and the rest **Done** → task stays **In QA**; header shows **Send back to developer**. (While any fix still waits for retest, neither Done nor Send back is shown — retest those first.)
- Mark the last remaining issue **Not a bug** → task does **not** auto-pass; header shows **Done**; clicking it passes the task.
- The person who marked an issue fixed (e.g. an admin who is also QA) does **not** see **Done** on that issue.

## Scenario 6 — Timer rules still apply
- While QA is paused, header shows **Resume QA** only; **Done** on issues is refused ("Start or resume the QA timer…").

## Automated checks
```bash
npm test
npm run typecheck
npm run lint
```
Key tests: `src/server/issues-qa.test.ts`, `src/server/work-qa.test.ts`, `src/components/work/item-actions-logic.test.ts`, `src/components/work/issue-sheet.test.tsx`, `src/lib/domain/issues.test.ts`.
