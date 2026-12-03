# QA "Done" replaces Verify and Finish testing — design

Date: 2026-12-03 · Size: small change

## Why
QA found the two-step finish confusing: after verifying the last fixed issue they still had to press a
separate **Finish testing** button, and the QA timer kept running until they did. QA wants one click
that says "this is done" and lets the task move on to Ready for prod by itself.

## Goals
1. On an issue, QA's **Verify** button is renamed **Done**; the issue's status shows as **Done**.
2. When QA marks an issue Done and nothing else on the task is open, reopened or waiting for retest,
   the QA round passes automatically: task → **Ready for prod**, QA timer closed, QA hours recorded on
   the submission, assignee and admins notified (same effects as today's clean Finish testing).
3. With no issues at all (or everything already resolved), the task header shows a **Done** button
   in place of Finish testing. One click passes the round the same way.
4. When QA has logged issues that are still open/reopened, the task header shows
   **Send back to developer** instead. QA logs every issue, clicks it once; the timer stops and the
   developer gets the task back as **QA failed** with the full list (today's failing Finish testing).
6. **QA can log extra issues on a task they already sent back** (user decision, 2026-12-03). Example:
   QA logs 4 issues, sends back, later finds 2 more — they can log those straight away without waiting
   for the next round. Allowed while the task is `qa_failed`, or in rework (`in_progress` / `paused` /
   `partial` with `qaCycles > 0`), for the QA who tested it (`item.qaUserId`) or an admin, who must
   still pass `canQaItem` (not their own work). No QA timer is required (none is running then), so these
   minutes aren't counted as QA time. The developer is notified at once; the existing resubmit gate
   already blocks resubmitting until all issues are fixed. The task's status does not change.
5. The **Finish testing** button goes away. The Assistant's "Finish QA" operation keeps working and is
   relabelled to match.

## Non-goals
- No change to the developer side (Mark fixed → Fixed — retest), Reopen, Not a bug, or comments.
- No change to who may act: you still can't mark your own fix Done; the QA timer must be running.
- Stored status values are unchanged (`verified` stays in the database; only the label changes), so
  reports, CSV exports and existing data keep working.

## Approaches
- **A. Send back as soon as an issue is logged** — simplest, but QA would have to stop after the first
  bug and the developer gets bugs one at a time. Rejected.
- **B. Explicit "Send back to developer" button (chosen by the user)** — QA logs everything, sends once.
- Auto-pass trigger: done inside the existing issue action on the server (not the client), reusing the
  Finish testing logic, so the Assistant and any other caller get the same behaviour.

## Design
- `src/lib/domain/issues.ts`: `ISSUE_LABEL.verified = "Done"`; error text "Only QA can mark an issue done."
- `src/server/work.ts`: `finishTesting` keeps its body (gate → pass/fail → close timers → submission →
  status → notify). Fail toast/dialog copy becomes "Send back to developer".
- `src/server/issues.ts` `actOnIssue`: after a `verify` save, if the task is `in_qa` and
  `finishTestingGate` is clean (no open/reopened/fixed left), call `finishTesting` → returns
  `{ passed: true }` so the UI can toast "Ready for prod ✅".
- `src/components/work/item-actions-logic.ts`: `availableActions` takes optional issue counts. While
  testing with the timer running: `logIssue`, then `qaDone` when nothing is unresolved and nothing awaits
  retest, or `sendBack` when something is unresolved, then `pause`. (When only retests remain, neither
  shows — QA marks those issues Done/Reopen.) Both call the existing `finishTesting` flow.
- Callers of `ItemActions` pass issue counts (item cards already have `issues`; the detail page derives
  them from `d.issues`).
- `issue-sheet.tsx`: Verify button → **Done**; toast "Done ✅", or "Done — task is Ready for prod ✅".
- Assistant operation title "Finish QA testing" → "Finish QA (Done / Send back to developer)".

## Left to the builder
Exact icons, button colours, and test wording; updating existing tests that assert on "Verify",
"Verified" or "Finish testing".
