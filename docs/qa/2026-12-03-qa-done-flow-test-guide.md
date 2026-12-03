# QA "Done" flow — manual test guide

Design: `docs/superpowers/specs/2026-12-03-qa-done-button-design.md`
Plan: `docs/superpowers/plans/2026-12-03-qa-done-button.md`

## What changed

| Before | Now |
|---|---|
| Issue button **Verify**, status **Verified** | Issue button **Done**, status **Done** (database value is still `verified`) |
| QA had to click **Finish testing** after verifying | During the tester’s active QA round, clicking **Done** on the last outstanding issue passes the task automatically: **Ready for prod**, QA timer closed, QA hours recorded, developer + admins notified |
| **Finish testing** button on the task | **Done** when there are no open issues · **Send back to developer** when issues are open · neither while any fix still waits for retest |
| QA could only log issues while testing (or on Ready for prod) | Eligible QA testers can log an issue while development, rework, or testing is in progress. Each fixed issue appears in **Issues to retest**. |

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
5. A second eligible tester can log an issue on the same task. They can also log issues during initial development.

## Scenario 4 — Retest individual fixes and sign off the task
1. The developer marks one issue **Fixed** with a comment. QA can open it immediately from **Issues to retest** and mark it **Done** or **Reopen**, while other issues remain open. For the full-round check below, leave all six fixes awaiting retest. Saving the final outstanding fix automatically submits the task for QA.
2. QA: **Start QA** on submission #2.
3. Expected header buttons while fixes await retest: **Log issue**, **Pause** only (no Done / Send back).
4. Click **Done** on issues #1–#5. Each toast says "Done ✅"; the task stays **In QA**.
5. Click **Done** on issue #6. Expected: toast "Done — task is Ready for prod ✅", task **Ready for prod**, QA timer closed, QA history shows a pass for submission #2.

## Scenario 5 — Mixed outcomes
- **Reopen** a fixed issue with a reason. The developer receives the comment immediately. During a submitted QA round the task returns to **QA failed**. Other fixed issues remain available for individual retest.
- Mark the last remaining issue **Not a bug** → task does **not** auto-pass; header shows **Done**; clicking it passes the task.
- The person who marked an issue fixed (e.g. an admin who is also QA) does **not** see **Done** on that issue.

## Scenario 6 — Timer rules still apply
- Pause the QA timer and mark an issue **Done**. The individual result saves. If it was the final issue, the round owner can **Resume QA** and use the task-level **Done** to sign off.

## Automated checks
```bash
npm test
npm run typecheck
npm run lint
```
Key tests: `src/server/issues-qa.test.ts`, `src/server/work-qa.test.ts`, `src/components/work/item-actions-logic.test.ts`, `src/components/work/issue-sheet.test.tsx`, `src/lib/domain/issues.test.ts`.
