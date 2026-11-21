# QA issue lists — design

**Status:** awaiting approval · **Size:** a project (touches the QA flow, statuses, drawer, QA queue, reports)

## Why
A single Pass/Fail with one reason can't track several bugs at once. QA needs a per-task bug sheet: each issue with what's wrong, who logged it and when, the developer's status and comments, and QA's retest status — so everyone can see how much is left to fix, and a task only becomes **Ready for prod** when every issue is verified.

## Goals
- QA (and the admin) log **issues** on a task; each issue has a title, description, severity, created by, created at, a status and a full history with comments.
- Developer marks each issue **Fixed** with a comment; QA retests: **Verified** or **Reopened** (with a comment). Loops until verified.
- A task becomes **Ready for prod** — the final status for QA'd tasks — only when no issue is open, fixed-awaiting-retest or reopened.
- Open-issue counts visible on the task, the QA queue, cards and the project.

## Non-goals
Attachments/screenshots (free-tier: text and links only); issues not tied to a task; external bug-tracker sync; per-issue time tracking.

## Approaches (decided with the team lead)
- **Replace Pass/Fail with the issue list — chosen.** "Fail" becomes "log issues"; one QA flow; commit-link submissions stay.
- Layer on top of Pass/Fail — rejected: two overlapping ways to fail a task.
- "Ready for prod" as the finish line — chosen. A separate "Released" step — rejected (extra click, work looks unfinished).

## How it works
**Issue statuses:** `open` → `fixed` (dev, comment required) → `verified` (QA) or `reopened` (QA, comment required) → `fixed` → … Also `not_a_bug` (QA/admin close it, comment required). *Unresolved* = open or reopened. *Awaiting retest* = fixed.

**Flow**
1. Dev submits as today (commit links) → **Ready for QA**.
2. QA presses **Start QA** (timer as today) → **In QA**. QA adds issues and retests fixed ones (Verified / Reopened).
3. QA presses **Finish testing**. Not allowed while any issue is still *fixed* (awaiting retest).
   - Any unresolved issue → task **QA Failed**, back to the same developer (submission's QA result = fail; reason = a list of the unresolved issues).
   - None → task **Ready for prod** (submission result = pass).
4. Dev presses **Start rework** (timer tagged rework, as today), marks issues **Fixed** with a comment, and can comment on any issue.
5. Dev presses **Mark complete**: allowed only when no issue is unresolved; commit links still required; the "what was failing and how you fixed it" box is prefilled from the issues' fix comments.
6. A QA can log a new issue on a **Ready for prod** task (regression) → the task goes back to **QA Failed**.

**Who can do what:** log issues, verify, reopen, mark not-a-bug, finish testing → QA (not on tasks they developed) and the admin. Mark fixed → the task's assignee and the admin. Comment on an issue → anyone on the project.

**Statuses:** new `ready_for_prod` = finished for QA'd tasks; `done` stays for tasks with QA not required. Everything that means "finished" (progress, projection, metrics, board, lists, parent roll-up, notifications) treats both as finished via one helper.

**Screens**
- Item drawer: new **Issues** tab — a sheet: #, title, severity, status, logged by · when, latest dev comment, QA status; counts header ("3 open · 1 awaiting retest · 5 verified"); row expands to description + history (status changes and comments with who/when). Buttons per role.
- Task cards, list rows, board cards, QA queue: "3 open issues" badge.
- Project page: new **Issues** tab listing every issue across tasks, filterable by status, with CSV.
- Report tab: QA loop shows issue counts per task.

**Notifications:** new or reopened issue → developer; issue fixed → the QA who logged it; task Ready for prod → developer and admin.

## My calls (correct me)
- Severity: Low / Medium / High / Critical, default Medium.
- Issues are numbered per task (#1, #2…).
- Old tasks: earlier Pass/Fail rounds stay in the history as they are; old "Done" tasks stay Done.
- QA first-pass metric unchanged (submission #1 passed = no unresolved issues after the first round).
