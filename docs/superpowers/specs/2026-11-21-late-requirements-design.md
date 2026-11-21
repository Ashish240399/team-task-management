# Late requirements — design

**Status:** awaiting approval · **Size:** small change

## Why
Stakeholders keep handing over new features after a project starts, and that delays it. The team lead wants every task to say **who asked for it and when**, so it's clear how much work arrived late, from whom, and how far it pushed the deadline — and to keep the freedom to move project dates.

## Goals
- Projects and tasks record **Requested by** (typed name; outside people, no login) and **Requested on** (date + time, can be backdated). Default: the admin's name and now.
- Every task has a **type**: **Original (PRD)**, **Late — requested by stakeholder**, or **Late — missed by me** (late-identified, tagged to the admin).
- A **Late work** summary per project: count and hours by requester, original vs late share of scope, and how much each late batch moved the projected finish.
- An easy **Extend deadline** path when late work pushes the finish past the deadline.

## Non-goals
Stakeholder accounts or logins; notifying stakeholders; moving deadlines automatically; a cross-project late-work report (can come later).

## Approach (chosen: B)
- **A. Automatic by date** — anything requested after the start date is late. No clicks, but can't tell stakeholder changes from missed work and mislabels PRD tasks entered a few days late. *Not chosen.*
- **B. You pick the type, with a smart default** — chosen. Default is *Original* while the project is Planning, *Late — stakeholder* once Active. "Missed by me" can only be your call.

## How it works
- **Data:** work items get `origin` (`original` | `late_stakeholder` | `late_missed`), `requestedBy` (text), `requestedAt` (date-time). Projects get `requestedBy`, `requestedAt`. Change requests get `requestedBy`, `requestedAt`, `origin`.
- **Planning projects:** the Add task / Add subtask form shows Type, Requested by (with suggestions from names used before) and Requested on. Subtasks start from the parent's values.
- **Active projects:** the Change Request editor asks once for Requested by, Requested on and Type; every item it adds inherits them. Re-estimates in that CR record the same requester on the CR.
- **Extend deadline:** when the CR preview shows the finish after the deadline, a button opens the existing date-change dialog with the reason prefilled (e.g. "Late requirements: Payments — requested by Rahul, 21 Nov"). The date change stays a separate, logged action (PRD-3).
- **Editing:** the admin can change an item's type / requester / date later from Edit item (audited).
- **Display:** item drawer shows "Requested by Rahul · 21 Nov 14:05 · Late — stakeholder"; list, board and timeline show a small **Late · Rahul** / **Late · missed** tag. The project page gets a **Late work** section (Report tab and a header stat).
- **Existing data (no migration script):** items without a type are read as *Late — stakeholder* if they came from a change request, otherwise *Original*; requester = the admin; requested on = created time.

## My calls (correct me)
- Member-proposed subtasks default to **Late — missed by me**, requested by the member who proposed them.
- Tasks made from a dependency default to **Late — missed by me**, requested by the admin.
- "Requested on" can't be in the future.
- Hours in the summary use estimates (planned impact) with logged time shown alongside.
