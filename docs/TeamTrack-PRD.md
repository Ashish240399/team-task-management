# Product Requirements Document
# TeamTrack: Team Task & Time Management

| | |
|---|---|
| **Document version** | 1.0 (Final for build) |
| **Date** | 21 November 2026 |
| **Product owner** | Team Lead (Admin) |
| **Platform** | Responsive web app + installable PWA (mobile and desktop) |
| **Tech stack** | Next.js (App Router, TypeScript) · MongoDB Atlas Free Tier (M0) · Vercel (free) |
| **Team size** | Up to 10 people |

### Revision history
| Version | Change |
|---|---|
| 0.1 | Initial draft |
| 0.2 | Project dates are set and edited by the Admin only. Tasks and subtasks are planned in hours. |
| 0.3 | Review decisions applied (passwords, QA, metrics, schedule, manual time, admins, team size) |
| 0.4 | Commit submission and QA loop history added |
| 0.5 | Daily work report and per-task time report added |
| 0.6 | Commits are pasted as GitHub/GitLab links. Fix description required on resubmission. |
| **1.0** | All of the above consolidated into this final document |

---

## Table of Contents
1. Overview
2. Users & Roles
3. Key Concepts & Glossary
4. Main User Flows
5. Functional Requirements
6. Permissions Matrix
7. Data Model
8. Non-Functional Requirements
9. Technical Architecture
10. Screens
11. Release Plan
12. Decisions Log
13. Assumptions, Risks & Team Rules
14. Out of Scope / Future Ideas

---

## 1. Overview

### 1.1 Problem
As team lead, I manage **several projects at the same time**. Each project has a **start date and a deadline**. We split the work into **tasks and subtasks**, and each one is given to **one person** with an **estimate in hours**. One person can work on several projects.

Today it is hard to:
- See who is working on what, across all projects, and whether each project will meet its deadline.
- Track **dependencies** between people ("I can't continue until X gives me Y").
- Re-plan the remaining work when **requirements change** or new tasks or subtasks are added mid-project.
- Know **how many hours a person really worked** in a day and **how long a task really took** compared with its estimate.
- Track the **QA loop**: which code was tested, why it failed, what the developer changed, and how many rounds it took.
- Measure **how competent each teammate is** from real data.

### 1.2 Goal
One app where:
- The **Admin** creates projects, divides them into tasks and subtasks, assigns each to a person with an hour estimate, manages scope changes, and sees progress, time and quality for everyone.
- **Developers** start, pause, resume and stop a timer on their work, raise dependencies, and submit finished work with **commit links**.
- **QA** tests submitted work and passes or fails it, with the full history kept.

### 1.3 Success criteria
| # | Criterion |
|---|---|
| S1 | Every task and subtask has an owner, an hour estimate, a status and logged actual time. |
| S2 | The Admin can see "Will project P meet its deadline?" within 10 seconds of opening the dashboard. |
| S3 | The Admin can see how many hours any person worked on any day, including breaks. |
| S4 | The Admin can see, for any task: estimated vs actual hours, every QA round, its commit links, failure reasons and fixes. |
| S5 | The Admin can see each person's estimate accuracy, within-estimate rate and QA first-pass rate for any date range. |
| S6 | Members can do all their daily actions (timer, submit, dependency, comments) from a phone. |

### 1.4 Non-goals (v1)
- No file or document upload (to stay within the MongoDB free tier).
- No self sign-up, password self-service or social login.
- No direct GitHub/GitLab API integration (links are pasted manually).
- No chat (task comments only), no email/SMS, no billing or client portal.
- No native App Store / Play Store apps. The PWA covers mobile.

---

## 2. Users & Roles

| Role | Who | What they can do |
|---|---|---|
| **Admin** | The team lead. **Only one admin.** The data model supports more later, but there is no UI for it. | Everything: users and credentials, projects and dates, tasks, estimates, assignments, scope changes, approvals, all reports. |
| **Member (Developer)** | Developers, designers, etc. | Sees only projects they belong to. Works on items assigned to them: timer, submit with commits, raise and resolve dependencies, comment, propose subtasks, request time corrections and manual entries. Sees **only their own** metrics. |
| **QA** | Testers (a member with the `QA` role tag) | Everything a Member can do, plus the QA queue and **Pass / Fail** with a reason. **Cannot QA items they developed.** |

A person can hold several role tags (e.g. Developer + QA). Only the Admin assigns roles.

---

## 3. Key Concepts & Glossary

```
Project (start date, deadline)
  └── Task ──┬── Subtask   (one level only)
             └── Subtask

Work item = a task with no subtasks, OR a subtask.
           → has: one assignee, estimate (hours), status, timer, submissions
```

| Term | Meaning |
|---|---|
| **Project** | A piece of client or internal work with a **start date** and **deadline**. Only the Admin sets or changes these. |
| **Task** | A unit of work in a project. If it has subtasks, its hours and status are **rolled up** from them and it can't be timed directly. |
| **Subtask** | A smaller piece of a task. Only one level is allowed. Always assignable and timeable. |
| **Work item** | Anything that has an assignee, an estimate and a timer (a task without subtasks, or a subtask). |
| **Estimate** | Planned effort in **hours** (0.25 h steps). Tasks and subtasks have **no calendar dates to fill in**. |
| **Time segment** | One Start→Pause (or Stop) run of the timer. |
| **Submission** | What a developer sends when marking an item complete: commit link(s) + descriptions (+ fix description on resubmission). Numbered #1, #2, #3… |
| **QA round** | One QA test of one submission, resulting in Pass or Fail. |
| **Dependency** | A request from one person to another for something they need in order to continue. |
| **Change Request (CR)** | A grouped scope change (add, remove or re-estimate items) in an active project. |
| **Baseline** | A saved snapshot of the plan, used to compare scope over time. |
| **Projection** | The app's calculated finish date for each item and project, based on remaining hours and people's capacity. |

---

## 4. Main User Flows

### 4.1 Admin sets up a project
1. Admin creates team members (username + generated password) and shares the credentials with each person directly.
2. Admin creates a project with a **start date and deadline** and adds members.
3. Admin adds tasks and subtasks, each with an **assignee** and **estimated hours**, and marks whether QA is needed.
4. Admin marks the project **Active**. The plan is saved as **Baseline v1** and the app shows the **projected finish vs deadline**.

### 4.2 Developer works on an item
1. Opens **My Work** and presses **Start** on an item. The timer runs.
2. Goes for lunch or tea, or to a meeting: presses **Pause** (optionally picking a reason). Presses **Resume** when back.
3. Needs something from a teammate: presses **Raise Dependency**, tags that person and describes what's needed. The item becomes **Blocked** until it's resolved.
4. When done and the code is pushed: presses **Mark Complete**, **pastes the GitHub/GitLab commit link(s)**, writes a description for each, and answers **"Ready for QA?"**.

### 4.3 QA loop
1. QA sees the item in the **Ready for QA** queue, presses **Start QA**, and tests the submitted commits.
2. **Pass:** the item becomes **Done** and nothing else changes.
3. **Fail:** QA writes the **failure reason**. The item goes back to the **same developer** automatically.
4. The developer presses **Start Rework** (timer runs, tagged as rework), fixes the work, then presses **Mark Complete** again with optional **new commit link(s)** and a required **"What was failing and how did you fix it?"** description.
5. The loop repeats until QA passes. **Every round is kept in history.**

### 4.4 Requirement change mid-project
1. Admin opens the project and creates a **Change Request**: adds, removes or re-estimates tasks and subtasks.
2. Admin sees a **preview**: new projected finish, whose workload grows, and whether the deadline is now at risk.
3. Admin applies it. A new baseline is saved, affected people are notified, and the timeline is recalculated.
4. If needed, the Admin directly edits the project **start date or deadline**. The change is logged in the project history.

---

## 5. Functional Requirements

### 5.1 Authentication & Credentials

| ID | Requirement |
|---|---|
| AUTH-1 | Login with **username + password** only. There is no sign-up page. |
| AUTH-2 | Only the Admin creates users: name, username, role tags, optional email/phone (reference only), and a password, either typed or **Generated** (12 readable characters). |
| AUTH-3 | Members and QA **cannot change** their username or password. There is no change-password screen for them. |
| AUTH-4 | The Admin **Credentials page** lists every user's username and password. Passwords are hidden by default, with **Reveal** and **Copy** buttons. Every reveal is recorded in the audit log. |
| AUTH-5 | The Admin can **reset** a password, **deactivate / reactivate** a user, **unlock** a locked account, and **force logout** (end all of the user's sessions). |
| AUTH-6 | **Logout** is available on every screen. A session lasts 7 days on a remembered device, otherwise 12 hours. |
| AUTH-7 | 5 wrong passwords in a row lock the account for 15 minutes. |
| AUTH-8 | Deactivated users cannot log in. Their history stays in all reports. Users are never hard-deleted. |

**How passwords are stored** (so the Admin can view them):
- A **bcrypt hash**, used to check logins.
- An **AES-256-GCM encrypted copy**, decrypted only when the Admin presses Reveal. The encryption key is a server environment variable (`CREDENTIAL_ENC_KEY`) and is never stored in the database.
- A database leak alone therefore does not expose passwords. These passwords must not be reused on any other service.

### 5.2 User & Capacity Management (Admin)

| ID | Requirement |
|---|---|
| USR-1 | Users list: name, username, roles, active/inactive, projects, current remaining assigned hours. |
| USR-2 | User profile: projects, assigned items, time logs, daily work reports, performance metrics. |
| USR-3 | **Working capacity** per user: default **Mon–Fri, 8 h/day, IST**, editable per user. |
| USR-4 | **Leave** per user (date range) and **global holidays**. Both are excluded from capacity. |

### 5.3 Projects (Admin)

| ID | Requirement |
|---|---|
| PRJ-1 | Create, edit or archive a project: name, code, description, priority, status (Planning / Active / On Hold / Completed / Cancelled). |
| PRJ-2 | **Start date and deadline are required** when creating a project. |
| PRJ-3 | **Only the Admin** can change the start date or deadline, at any time. Everyone else sees them read-only. Every change is saved in the project's **date history** (old date, new date, reason, when) and re-runs the timeline projection. Members are notified. |
| PRJ-4 | The project's start date and deadline are the **only calendar dates entered** in the plan. Task and subtask dates are calculated. |
| PRJ-5 | Add or remove members. Members only see projects they belong to. |
| PRJ-6 | Project views: **List** (task/subtask tree), **Board** (Kanban by status), **Timeline** (bars per item against the deadline), **Change history**, **Report**. |
| PRJ-7 | Project header: % complete (by hours), hours estimated / logged / remaining, **projected finish vs deadline**, health badge 🟢 On track / 🟡 At risk / 🔴 Will miss. |
| PRJ-8 | **Baseline v1** is saved when the project becomes Active: start date, deadline, every item's estimate and assignee. |

### 5.4 Tasks & Subtasks

| ID | Requirement |
|---|---|
| TSK-1 | The Admin creates tasks and subtasks: title, description, priority (Low/Medium/High/Critical), **one assignee**, **estimated hours** (0.25 h steps), **QA required** (default Yes), tags. |
| TSK-2 | **Hour-based timeline:** no start or due date is entered. The app calculates a **projected start and finish** for each item (§5.10), shown read-only. |
| TSK-3 | **One level of subtasks.** A task with subtasks rolls up estimate, actual time, progress and status. |
| TSK-4 | Reassign at any time. Already-logged time stays with whoever logged it. |
| TSK-5 | Members can view all items in their projects, but can only act on items **assigned to them**. |
| TSK-6 | Optional **"blocked by task"** link (Task A can't start until Task B is Done) for planning order. |
| TSK-7 | Members may **propose a subtask** under their own task when they discover extra work. It shows as *Proposed* until the Admin approves it and sets the estimate. |
| TSK-8 | Comments with **@mentions** on every item (text and links only, no attachments). |
| TSK-9 | Activity history per item: every status change, reassignment, estimate change, submission, QA result and dependency event, with who and when. |

### 5.5 Status Workflow

```
 To Do ─► In Progress ◄──► Paused
              │  ▲
              │  └── dependency resolved
              ▼
           Blocked (open dependency)

 In Progress ─► Mark Complete (Submission #n with commit links)
                     │
                     ├─ QA not required ─────────────────────────► Done ✅
                     │
                     └─ Ready for QA ─► In QA ─┬─ Pass ──────────► Done ✅
                                               └─ Fail (reason) ─► QA Failed
                                                                      │
                                     Start Rework ◄───────────────────┘
                                     (In Progress, time tagged "rework")
                                     → Mark Complete again (Submission #n+1)
```

| ID | Requirement |
|---|---|
| WF-1 | **Start** on a To Do item sets it to *In Progress* and starts the timer. |
| WF-2 | **Mark Complete** requires a submission (§5.7) and the answer to **"Ready for QA?"**: *Yes, QA can start* or *No QA needed*. That answer overrides the item's default, and the Admin can see it. |
| WF-3 | **Ready for QA** items appear in the QA queue, **excluding items the QA person developed** (no self-QA). |
| WF-4 | **Start QA** sets the item to *In QA* and starts the QA person's timer (logged as QA time). |
| WF-5 | **QA Pass** sets the item to *Done*. |
| WF-6 | **QA Fail** requires a reason and sets the item to *QA Failed*. It is **automatically returned to the same developer**, who is notified. |
| WF-7 | **Start Rework** sets the item back to *In Progress*. That time is tagged **rework**, and the QA cycle count goes up by 1. |
| WF-8 | **Blocked** is set automatically while an unresolved dependency exists (§5.8). The timer pauses, and blocked time is tracked but **not counted as effort**. |
| WF-9 | The Admin can override any status, with a reason that is written to the audit log. |
| WF-10 | A task with subtasks gets a **derived status**: Done when all subtasks are Done, In Progress if any is in progress, and so on. |

### 5.6 Timer & Time Tracking

The developer **controls the timer manually** (start, pause, resume, stop) so breaks like lunch and tea are not counted as work. This lets the Admin see both **how much someone works in a day** and **how long each task takes**.

| ID | Requirement |
|---|---|
| TMR-1 | **Start / Pause / Resume / Stop** are manual and can be used any number of times. Each run is a **time segment**. Actual time = sum of segments. |
| TMR-2 | **Pause reason** (optional, one tap): *Lunch*, *Tea / Short break*, *Meeting*, *Switching task*, *End of day*, *Other*. |
| TMR-3 | **Independent concurrent timers.** A user can run timers on multiple tasks at once. Starting another item leaves existing timers running. Each user/item pair has at most one active timer. Pausing or completing one item affects only its timer. Each timer records its full elapsed time, including overlaps with other tasks. |
| TMR-4 | **Server clock only.** Start and stop times come from the server, so changing the phone or PC clock has no effect. |
| TMR-5 | **Auto-pause safety:** a timer running longer than the cutoff (default **10 h**, Admin-configurable) auto-pauses at the cutoff and is flagged **Needs review**. |
| TMR-6 | **Midnight split:** a segment that crosses midnight (IST) is split, so each day's total is correct. |
| TMR-7 | A persistent **running-timer list** is shown on every screen (sticky at the bottom on mobile), with separate elapsed time and Pause / Complete buttons for each active task. |
| TMR-8 | **No editing of time by members.** They can send a **time correction request** (with a reason) on an existing entry, and the Admin approves or rejects it. Both the original and corrected values are kept. |
| TMR-9 | **Manual time entry:** for a forgotten timer, a member can add an entry (item, start, end, reason) on their own items. It is **Pending** and **does not count** until the Admin approves it. Approved manual entries are marked "manual" in reports. |
| TMR-10 | Time types: **dev**, **rework** (after a QA fail), **QA**. They are reported separately. |

### 5.7 Submissions, Commit Links & QA Loop History

| ID | Requirement |
|---|---|
| SUB-1 | **Commit links are optional for Mark Complete.** When adding a commit, the developer **copies the commit link from GitHub or GitLab and pastes it**, then writes a required **description** of what the commit does. Several commits can be added ("+ Add another commit"). Blank rows are ignored. |
| SUB-2 | **Accepted link formats** (validated on paste):<br>• GitHub: `https://github.com/<owner>/<repo>/commit/<sha>`<br>• GitHub PR commit: `https://github.com/<owner>/<repo>/pull/<n>/commits/<sha>`<br>• GitLab (gitlab.com or self-hosted): `https://<host>/<group>/<project>/-/commit/<sha>`<br>The app reads the **provider, repository and commit ID** from the link and shows them (e.g. *GitHub · org/web-app · a1b2c3d*). Branch, file or other links are rejected with the message "Paste a commit link, not a branch or file link". |
| SUB-3 | Each Mark Complete creates a numbered **Submission** (#1, #2, #3…) with: developer, date and time, commits, optional note, and the hours worked since the previous submission. |
| SUB-4 | **Fix description is required from Submission #2 onward:** "What was failing and how did you fix it?" It appears next to QA's failure reason, so the history reads *QA said X → developer fixed it by Y*. |
| SUB-5 | **The QA result is stored on the submission it tested:** QA person, Pass/Fail, failure reason (required on fail), QA time, date and time. |
| SUB-6 | Commit links are optional on resubmission. Any supplied commit must be new: a commit already used in an earlier submission of the same item is rejected. |
| SUB-7 | Items with **QA not required** can be completed without commits. Their result shows as "QA not required". |
| SUB-8 | **History is permanent and append-only.** Members can't edit or delete submissions or QA results. The Admin can fix a wrongly pasted link, and the fix is written to the audit log. |
| SUB-9 | **Submission history view** on each item, newest first, with **clickable commit links** that open GitHub/GitLab in a new tab:<br>`#3 · 24 Nov 16:10 · 🔗 a1b2c3d "Show error toast" · Fix: "Toast wasn't triggered on 401" · QA ✅ Passed`<br>`#2 · 23 Nov 12:40 · 🔗 9f8e7d6 "Handle null user" · Fix: "Null user caused 500, now returns 401" · QA ❌ "Error toast not shown"`<br>`#1 · 22 Nov 18:05 · 🔗 4c5d6e7 "Login API integration" · QA ❌ "500 on wrong password"` |
| SUB-10 | **The link and its details are stored separately**: the full URL plus the commit ID, repository and descriptions. If a link later stops working (§13.3), the history still shows what was submitted and why. |
| SUB-11 | **No Git API integration in v1.** Only the link format is checked, so private repos work too. Viewers need repository access to open a link. |

### 5.8 Dependencies (person-to-person)

| ID | Requirement |
|---|---|
| DEP-1 | From their item, a member presses **Raise Dependency**: chooses the **person** (a project member), describes **what is needed**, sets a **needed-by date**, and optionally links the provider's task. |
| DEP-2 | The tagged person is notified, and the request appears in their **"Requested from me"** list. |
| DEP-3 | Lifecycle: **Open → Acknowledged → Delivered** (provider adds a note) **→ Resolved** (requester confirms). The requester can **reject the delivery**, which returns it to Acknowledged. |
| DEP-4 | While a dependency is unresolved, the item is **Blocked**, unless the requester chooses "keep working in parallel". |
| DEP-5 | The Admin sees all open dependencies across projects: age, who is waiting on whom, overdue ones highlighted. |
| DEP-6 | If the request is real new work, the Admin can **convert it into a subtask** for the provider, with an estimate, in one click. |
| DEP-7 | Tracked metrics: time to acknowledge, time to deliver, number of times each person was the cause of a block. |

### 5.9 Scope Changes & Re-planning

| ID | Requirement |
|---|---|
| CHG-1 | In an Active project, adding, removing or re-estimating items is grouped into a **Change Request**: title, reason, list of changes. |
| CHG-2 | **Preview before applying:** new projected finish date, whose queues grow, and whether the deadline becomes at risk. |
| CHG-3 | Applying a CR re-runs the projection and saves a **new baseline**. The project shows "Baseline v1 → v3" with the hours and finish-date difference per CR. |
| CHG-4 | Items added via a CR are tagged **"Added mid-project"**, so reports can separate the original scope from changes. |
| CHG-5 | Affected members are notified of new or changed assignments. |
| CHG-6 | Project date changes don't need a CR. They follow PRJ-3 but are shown in the same change history. |

### 5.10 Timeline Projection

A simple, explainable forward scheduler:
1. For each person, build a **queue** of their unfinished items, ordered by: blocked-by-task order → priority → Admin's manual order → creation order.
2. **Remaining hours** = max(estimate − actual, 0). If an item is over its estimate and not done, assume 25% of the estimate is still left (configurable) and flag it **Over estimate**.
3. Fill each person's **daily capacity** (minus leave and holidays) **across all their projects**, starting no earlier than the project's start date. This gives each item a projected start and finish.
4. An item can't start before the projected finish of the task it is blocked by.
5. **Project projected finish** = the latest item finish.
6. **Health:** 🟢 finish ≤ deadline − buffer (default 1 working day) · 🟡 within buffer · 🔴 after the deadline.
7. It is recalculated on any change (estimate, assignment, status, CR, dates, capacity, leave) and nightly.
8. The Admin can **drag to reorder** a person's queue to change priorities.

### 5.11 Performance Metrics

The Admin sees everyone's metrics. Members and QA see **only their own**. Every metric shows its sample size (e.g. "based on 14 items").

| Metric | Definition |
|---|---|
| **Estimate accuracy** | Σ estimated ÷ Σ actual dev hours (excluding rework) on completed items. 1.0 = perfect. |
| **Within-estimate rate** | % of completed items where actual dev hours ≤ estimate (+ tolerance, default 10%). |
| **QA first-pass rate** | % of QA'd items that passed on Submission #1. |
| **Avg submissions to pass** | Average number of QA rounds per item before passing. |
| **Rework hours** | Hours logged after QA fails. |
| **Blocked hours** | Time waiting on dependencies. Shown, but **not counted against** the person. |
| **Dependency responsiveness** | Median time to acknowledge and to deliver requests made to them. |
| **Utilization** | Worked hours ÷ capacity hours. |
| **Throughput** | Items and estimated hours completed. |

### 5.12 Reports

| ID | Report | Contents |
|---|---|---|
| RPT-1 | **Daily work report** (per person, per day) | First start and last stop · **total worked hours** · **total break time** split by pause reason (e.g. Lunch 45 m, Tea 20 m) · number of breaks · tasks worked on with hours each · worked vs capacity (e.g. "6 h 40 m of 8 h, 83%"). |
| RPT-2 | **Day timeline** | A horizontal bar across the day: worked segments colored by task, breaks in grey with their reason. |
| RPT-3 | **Timesheet** (weekly/monthly) | Grid of people × days with worked hours and totals. Short days are highlighted. |
| RPT-4 | **Per-task time report** | Total time (dev / rework / QA) · **estimate vs actual** (e.g. "Est 6 h · Actual 7 h 15 m · +21%") · every segment with date, start, end and pause reason · worked time vs calendar span ("7 h 15 m over 3 days") · time per submission. |
| RPT-5 | **QA loop report** | Per item: all submissions, commit links, fix descriptions, QA results and reasons. |
| RPT-6 | **Project report** | Estimate vs actual per item, scope-change history and baselines, QA failures, deadline status. |
| RPT-7 | **Team scorecard** (Admin only) | All members with the §5.11 metrics, sortable, with trend vs the previous period. |
| RPT-8 | **CSV export** | Available for every report. |

### 5.13 Notifications (in-app)

| ID | Requirement |
|---|---|
| NTF-1 | A **notification bell** with an unread count, refreshed every 30–60 seconds. |
| NTF-2 | **Events:** assigned or reassigned to you · @mentioned · dependency raised for you or delivered to you · QA failed (developer) · item ready for QA (QA) · item at 80% / 100% of its estimate · project deadline in 3 days or now at risk · project dates changed · timer auto-paused · time correction or manual entry approved/rejected · (Admin) new manual entry, correction request or proposed subtask waiting for you. |
| NTF-3 | Phase 3: optional **browser push notifications** on the installed PWA. |
| NTF-4 | No email or SMS in v1. |

### 5.14 Dashboards

**Admin home**
- **Project cards:** health badge, % complete, projected finish vs deadline, open dependencies.
- **Needs attention:** items over their estimate, at-risk projects, dependencies open more than 2 days, timers needing review, time corrections, **manual entries awaiting approval**, proposed subtasks.
- **Live now:** who has a timer running and on which item.
- **Today:** each person's worked hours so far, and whether they are on break.
- **Workload:** remaining assigned hours vs capacity for the next 2 weeks, with over-allocation in red.

**Member home ("My Work")**
- Running timer bar with Start / Pause / Resume / Complete.
- My items: In Progress · To Do · QA Failed (rework) · Blocked · Ready for QA.
- Dependencies: *I'm waiting on* / *Requested from me*.
- Today's and this week's hours, pending manual entries, **Add time manually** button.
- Link to my own performance.

**QA home**
- Ready for QA queue (excluding own items) · In QA · Recently failed.

### 5.15 Audit Log (Admin)
Every create, update and delete on users, credentials (including each reveal), projects and dates, items, statuses, time logs, approvals, submissions and link corrections, and CRs is logged with who, when, and before/after values. Kept for 180 days.

### 5.16 Settings (Admin)
Timezone (default Asia/Kolkata), default working days and hours, global holidays, timer auto-pause cutoff (10 h), deadline buffer (1 day), over-estimate remainder (25%), within-estimate tolerance (10%), and **Export all data (JSON)**.

---

## 6. Permissions Matrix

| Action | Admin | Member | QA |
|---|:-:|:-:|:-:|
| Create/edit users, view & reset credentials | ✅ | ❌ | ❌ |
| Change own username/password | ✅ | ❌ | ❌ |
| Create/edit projects and members | ✅ | ❌ | ❌ |
| Set/change project start date & deadline | ✅ | View only | View only |
| Create tasks/subtasks, estimates, assign | ✅ | Propose subtask | Propose subtask |
| View project items | All | Own projects | Own projects |
| Start/pause/resume/stop timer | Any item | Own items | Own items + QA |
| Mark Complete with commit links | ✅ | Own items | Own items |
| QA Pass / Fail | ✅ | ❌ | ✅ (not own items) |
| Raise dependency | ✅ | ✅ | ✅ |
| Acknowledge/deliver dependency | ✅ | When tagged | When tagged |
| Edit time logs | ✅ | ❌ (request) | ❌ (request) |
| Add manual time entry | ✅ | Own (needs approval) | Own (needs approval) |
| Apply Change Requests | ✅ | ❌ | ❌ |
| Performance metrics | Everyone | Own only | Own only |
| Daily work / time reports | Everyone | Own only | Own only |
| Team scorecard | ✅ | ❌ | ❌ |
| Comment / @mention | ✅ | ✅ | ✅ |
| Audit log, settings, data export | ✅ | ❌ | ❌ |

---

## 7. Data Model (MongoDB)

| Collection | Key fields |
|---|---|
| `users` | `_id, name, username (unique), passwordHash, passwordEnc, roles[] (admin/member/qa), isActive, capacityHoursPerDay, workDays[], failedLogins, lockedUntil, createdAt` |
| `sessions` | `_id, userId, tokenHash, userAgent, expiresAt (TTL), createdAt` |
| `projects` | `_id, name, code, description, startDate, deadline, dateHistory[{field, from, to, reason, by, at}], status, priority, memberIds[], baselineVersion, projectedFinish, health, createdAt` |
| `workItems` | `_id, projectId, parentId (null = task), type (task/subtask), title, description, priority, assigneeId, estimateHours, actualDevHours, reworkHours, actualQaHours, blockedHours, status, qaRequired, qaCycles, projectedStart, projectedFinish, blockedByItemIds[], addedViaCrId, isProposed, queueOrder, completedAt, createdAt` |
| `timeLogs` | `_id, workItemId, projectId, userId, kind (dev/rework/qa), source (timer/manual), approvalStatus (approved/pending/rejected), startedAt, endedAt, durationMin, workDate (IST), pauseReason, submissionNumber, reason, autoPaused, needsReview`. Index `(userId, workDate)`. |
| `submissions` | `_id, workItemId, projectId, number, developerId, commits[{url, provider (github/gitlab), repo, commitId, description}], fixDescription (required from #2), note, devHoursSinceLast, submittedAt, qaRequired, qa{userId, result (pending/pass/fail/not_required), reason, qaHours, at}`. Duplicate-commit check per item. |
| `dependencies` | `_id, workItemId, projectId, requesterId, providerId, providerItemId?, description, neededBy, status, keepWorking, events[{status, by, at, note}]` |
| `changeRequests` | `_id, projectId, title, reason, changes[], appliedBy, appliedAt, baselineFrom, baselineTo, finishBefore, finishAfter` |
| `baselines` | `_id, projectId, version, startDate, deadline, items[{id, estimateHours, assigneeId}], totalHours, projectedFinish, createdAt` |
| `comments` | `_id, workItemId, authorId, body, mentions[], createdAt` |
| `timeCorrections` | `_id, timeLogId, requesterId, requestedStart, requestedEnd, reason, status, decidedBy, decidedAt` |
| `leaves` | `_id, userId (null = holiday), from, to, note` |
| `notifications` | `_id, userId, type, refId, text, isRead, createdAt (TTL 90 days)` |
| `auditLogs` | `_id, actorId, entity, entityId, action, before, after, at (TTL 180 days)` |
| `settings` | One document with the values in §5.16 |

**Free-tier fit:** text-only data. For up to 10 people, that's about 1,000 items and 10,000 time logs a year, **under 25 MB a year** against the 512 MB limit. TTL indexes keep notifications, sessions and audit logs bounded.

---

## 8. Non-Functional Requirements

| Area | Requirement |
|---|---|
| **Security** | HTTPS only. httpOnly, Secure, SameSite cookies. bcrypt (cost 12) for login. AES-256-GCM for viewable passwords, with the key in an env variable. Role checks on **every** server action (not just hidden buttons). Input validated with Zod. Login rate limiting and lockout. |
| **Data integrity** | Timer times from the server only. Submissions, QA results and dependency events are append-only. Every Admin override is audited. |
| **Performance** | Dashboard loads in under 2 s on 4G. Timer actions respond in under 500 ms. |
| **Mobile** | Mobile-first responsive UI, usable at 360 px width. Bottom tab bar on mobile, sidebar on desktop. Installable PWA. |
| **Availability** | Hosted on Vercel + Atlas free tiers. No offline editing in v1 (the app shell loads offline). |
| **Time & locale** | Stored in UTC, shown in IST. Day boundaries for reports use IST midnight. |
| **Backup** | "Export all data (JSON)" button, with a weekly reminder to the Admin. |
| **Privacy** | Each member's time and metrics are visible only to themself and the Admin. |

---

## 9. Technical Architecture

| Layer | Choice |
|---|---|
| Frontend + Backend | **Next.js (App Router, TypeScript)**: Server Components, Server Actions, Route Handlers |
| Database | **MongoDB Atlas M0** via **Mongoose** |
| Auth | Custom username/password auth with DB-stored sessions (enables force logout). Next.js middleware for route protection by role. |
| UI | **Tailwind CSS + shadcn/ui**, Recharts for charts, a lightweight custom timeline/Gantt |
| Validation | **Zod**, shared between client and server |
| Scheduled jobs | **Vercel Cron** (daily): projection refresh, deadline alerts, timer auto-pause check, midnight split |
| Hosting | **Vercel Hobby** (free) |
| Environment variables | `MONGODB_URI`, `SESSION_SECRET`, `CREDENTIAL_ENC_KEY`, `APP_TIMEZONE` |

The first Admin account is created by a one-time **seed script**, using credentials from environment variables.

---

## 10. Screens

| # | Screen | Who |
|---|---|---|
| 1 | Login | All |
| 2 | Admin Home dashboard | Admin |
| 3 | My Work (member home) | Member/QA |
| 4 | QA Queue | QA |
| 5 | Projects list | All (filtered) |
| 6 | Project detail: List / Board / Timeline / Change history / Report | All (filtered) |
| 7 | Work item drawer: details, timer, subtasks, dependencies, **submission & QA history with commit links**, comments, activity, time segments | All (filtered) |
| 8 | Submit dialog: paste commit link + description rows, fix description (from #2), "Ready for QA?", note | Developer |
| 9 | QA result dialog: Pass / Fail + reason | QA |
| 10 | Raise / manage dependency | All |
| 11 | Change Request editor + preview | Admin |
| 12 | Users & Credentials | Admin |
| 13 | User profile + performance | Admin (all), member (self) |
| 14 | Daily work report + day timeline | Admin (all), member (self) |
| 15 | Timesheet | Admin (all), member (self) |
| 16 | Team scorecard & reports | Admin |
| 17 | Approvals: manual time entries, time corrections, proposed subtasks | Admin |
| 18 | Notifications | All |
| 19 | Settings, holidays, data export | Admin |
| 20 | Audit log | Admin |

---

## 11. Release Plan

### Phase 1: MVP (core daily loop)
- Login, Admin user management, credentials page (reveal/copy/reset/deactivate/force logout)
- Projects with start date and deadline (Admin-only edit + date history), members
- Tasks and subtasks with assignee and hour estimates
- Status workflow, concurrent task timers (start/pause/resume/stop, pause reasons, one active timer per user/item, server time, auto-pause, midnight split)
- Submissions with pasted GitHub/GitLab commit links, descriptions, fix descriptions
- QA queue, Pass/Fail, auto-return to the developer, full QA loop history
- Dependencies (raise → acknowledge → deliver → resolve, auto-block)
- My Work, QA home, basic Admin dashboard (Live now, Today, Needs attention)
- Daily work report and per-task time report
- In-app notifications, comments with @mentions
- Responsive mobile layout

### Phase 2: Planning & insight
- Timeline projection, health badges, workload view, queue reordering
- Change Requests, baselines and preview
- Performance metrics, team scorecard, timesheet, project and QA loop reports, CSV export
- Manual time entries and time corrections with Admin approval
- Leave and holidays

### Phase 3: Polish
- Installable PWA + browser push notifications
- Timeline/Gantt view, Kanban drag-and-drop
- Audit log viewer, data export, settings screen refinements

---

## 12. Decisions Log

| # | Topic | Decision |
|---|---|---|
| D1 | Project dates | Start date and deadline are required. **Only the Admin** can change them, and changes are logged. |
| D2 | Task timeline | Tasks and subtasks are planned in **hours only**. Their dates are calculated. |
| D3 | Viewing passwords | **Allowed.** Encrypted copy + bcrypt hash, and each reveal is audited. |
| D4 | QA fail | **Returns automatically to the same developer.** |
| D5 | Self-QA | **Not allowed.** QA must be a different person. |
| D6 | Metrics visibility | Admin sees everyone. Members see **only their own**. |
| D7 | Nesting | **Task → Subtask**, one level. |
| D8 | Schedule | **IST, Mon–Fri, 8 h/day** default, editable per person. |
| D9 | Manual time | **Allowed with Admin approval.** It doesn't count until approved. |
| D10 | Admins | **One admin.** |
| D11 | Team size | **Up to 10 people.** The free tier is enough. |
| D12 | Commits | Developer **pastes GitHub/GitLab commit links** + description. Every QA round is kept. |
| D13 | Fix description | **Required** on every resubmission after a QA fail. |
| D14 | Timer | **Manual** start/pause/resume/stop, so breaks aren't counted. Used for daily work and per-task reports. |
| D15 | Uploads | **None** (free tier). |

---

## 13. Assumptions, Risks & Team Rules

### 13.1 Assumptions
- Everyone has a smartphone or computer with internet access while working.
- Teams use GitHub or GitLab, and the Admin has access to the repositories (needed to open commit links).
- Credentials are shared with team members directly by the Admin, outside the app.

### 13.2 Risks & mitigations
| Risk | Mitigation |
|---|---|
| Forgotten timers inflate hours | Auto-pause cutoff + "Needs review" flag + midnight split |
| People forget to start the timer | Manual entry with Admin approval, shown as "manual" in reports |
| Commit links stop working later | Commit ID, repo and descriptions are stored separately from the link (SUB-10), plus the team rule below |
| Viewable passwords are sensitive | Encrypted at rest with the key outside the DB, reveals audited, passwords not reused elsewhere |
| Metrics judged on too little data | Sample size shown with every metric. Blocked time is not counted against people. |
| Free-tier limits | Text-only data, TTL cleanup, ~25 MB/year expected vs 512 MB |

### 13.3 Commit links: when they may stop opening
A saved commit link can be opened at any time, **as long as**:
1. The viewer is **signed in to GitHub/GitLab with access** to that repository (for private repos).
2. The commit **still exists**: a **force-push, rebase or squash** of the branch after submission can make the original commit unreachable.
3. The **repository isn't deleted or moved** (GitHub usually redirects after a rename).

### 13.4 Team rules (to be shared with the team)
- **Start the timer when you start working, and pause it for every break.**
- **Do not force-push, rebase or squash a branch after its commits are submitted for QA.**
- Always paste a **commit** link (not a branch or file link), with a clear description.
- On resubmission, explain **what was failing and how you fixed it**.
- Raise a dependency as soon as you're blocked. Don't wait.

---

## 14. Out of Scope / Future Ideas
- GitHub/GitLab API integration (auto-verify commits, show commit messages, link pull requests)
- Email or WhatsApp notifications
- File attachments (would need paid storage)
- Multiple admins / co-lead UI
- Client view of project progress
- Native mobile apps
- Offline mode with sync
