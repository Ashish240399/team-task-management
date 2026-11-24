# Project sprints and development timelines

Status: implemented — user delegated implementation choices on 24 November 2026; sprint membership is visible throughout task tracking. Automated verification and independent review are recorded in the implementation plan.

Date: 24 November 2026

## Intent

Organize delivery as Project → Sprint → Task → Subtask. Plan development at subtask level so its dates roll up to the task and fit the sprint's development window. Reserve the remaining sprint days for QA, bug fixing, and deployment. Assign people to projects, while developers access only their own work and administrators access all work.

The user confirmed that a sprint means **10 working days**, excluding non-working days and shared holidays. The user also confirmed that the existing database contains dummy data that will be removed, so this design does not need a legacy task compatibility path.

## Existing system and constraints

- Next.js App Router, React, TypeScript, MongoDB/Mongoose, Zod, Vitest, and Testing Library. Extend these conventions without adding dependencies.
- Projects already have members, start dates, deadlines, and audited date changes.
- Tasks and subtasks share the WorkItem model. Subtasks cannot have children. Estimates, time logs, QA, issues, dependencies, proposals, and change requests already exist.
- A forward scheduler uses estimates, individual capacity, working days, leave, and shared holidays. Its projected dates describe remaining work; they are distinct from the development dates this feature introduces.
- Project membership currently permits reading everyone's tasks. Restricting the UI alone would leave direct server calls and reports exposed.
- Active projects currently require change requests for new top-level tasks and changes to their estimates. Preserve that history and policy.
- The existing roles are admin, member, and qa. A deployment day does not require a new DevOps login role.

## Goals

1. Administrators create and maintain sprints inside projects.
2. Every new task belongs to one sprint in its own project; every subtask inherits its task's sprint.
3. Every sprint contains six development days, three QA/bug-fixing days, and one deployment day.
4. Administrators assign development start and finish dates to subtasks, with server-side validation against the six development days.
5. Task dates derive from approved subtasks, and sprint summaries aggregate tasks without double-counting parent estimates.
6. Developers see only their assignments throughout lists, boards, timelines, details, reports, issues, and server actions. Admins see all work. Project QA members retain the visibility needed for testing.
7. Deliver using test-first red → green → refactor cycles and regression checks.

## Approaches

### A. Extend the current system with a strict hierarchy — recommended engineering choice

Add a Sprint model, required sprint references on work items, and planned development dates. Reuse existing task forms, project views, QA, estimates, and scheduling. Require the full hierarchy for all work after the dummy-data reset; do not build an Unscheduled group or compatibility mode.

This keeps established, tested workflows while enforcing a consistent new structure. It requires updating every task-creation path and every affected read/authorization path. Existing dummy work is removed in a separate, explicitly invoked reset step rather than migrated.

### B. Rebuild the application and planning workflows

Replace the current task, planning, timer, and QA implementation around sprints. A clean database makes this possible, but discards useful, tested behavior and expands the work beyond the requested hierarchy and privacy changes.

Proceed with A as the proposed implementation approach. The user has delegated implementation choices; final approval of this document confirms the intended behavior.

## Sprint calendar

- Use the application's configured default working week and shared holiday ranges to select the ten working dates. Personal leave affects a developer's capacity, not the shared sprint calendar.
- Admin supplies a name and start date. Reject a start on a non-working day and show an actionable error.
- Dates 1–6 are development; dates 7–9 are QA and developer bug fixing; date 10 is deployment. All boundaries are inclusive date-only values in the application's calendar.
- Show a preview of all three phase ranges before saving.
- Store the ten working dates as a snapshot. Later holiday or working-week changes do not silently move an existing sprint. An explicit sprint-date edit recalculates the snapshot and validates existing schedules.
- Proposed builder choices: a sprint must fit the project's start/deadline and may not overlap another sprint in the same project. Different projects may have overlapping sprints.
- Reject project-date or sprint-date edits that would strand existing sprints or development schedules outside their allowed ranges; explain what needs rescheduling.
- Sprint phase is derived from today's date: upcoming, development, QA/bug fixing, deployment, or elapsed. Do not equate elapsed time with completed delivery.

For a Monday–Friday calendar without holidays:

```text
Sprint starting Mon 30 Nov 2026
Development: Mon 30 Nov – Mon 7 Dec  (6 working days)
QA + fixes:  Tue 8 Dec – Thu 10 Dec  (3 working days)
Deployment: Fri 11 Dec              (1 working day)
```

## Data and write rules

- Sprint: projectId, name, startDate, workingDates[10], timestamps. Derive phase boundaries from the snapshot through a pure domain helper.
- WorkItem: required sprintId; plannedStartDate and plannedFinishDate for development ranges. Parent tasks derive their range from approved children; proposals may remain unplanned until approval.
- A new top-level task requires a valid sprint from the same project. This applies to normal creation, change-request additions, and dependency-to-task conversion.
- Subtasks inherit sprintId from the parent; callers cannot choose a different sprint. Validate parent/project identity and prohibit grandchildren.
- Reassigning a task to a sprint updates its children in a transaction. The admin explicitly confirms shifting approved subtask dates to the same development working-day positions in the target sprint; validate all new schedules and capacities before writes. Sprint-date editing offers the same explicit shift option. Without that confirmation, reject dates outside the target development window rather than silently changing commitments.
- No new or edited work item may bypass sprint membership. Subtasks cannot be created under a parent with missing or invalid sprint membership; respond with an actionable validation error rather than silently creating orphan work.
- Admin owns sprint management, assignment, estimates, and schedule edits. Developers retain the existing ability to propose subtasks under their own task; approval assigns the required development dates and inherited sprint.
- Keep all writes audited and invalidate affected views. Keep assignment notifications and existing late-work metadata.

## Development timelines and roll-ups

- Subtasks need both a planned start and finish date. Reject invalid dates, reversed dates, non-working endpoints, partial ranges, and ranges outside the sprint's six development dates.
- A task without approved subtasks may have its own development range. When it is split, dates and estimates roll up from approved subtasks. Proposed subtasks do not change committed scope.
- Task planned start = earliest approved subtask start; planned finish = latest approved subtask finish. Incomplete schedules are labeled Unplanned instead of displaying a falsely complete roll-up.
- The existing automatic Remaining work subtask must preserve scope and receive the original task's development range when it has one. If no valid range exists, require the admin to supply it while splitting.
- Sprint summaries show development deadline, task/subtask counts, planned development hours, logged development/rework hours, and completion progress using leaf work only. An empty sprint shows zero progress.
- Reuse personal capacity, leave, and shared holidays to reject an estimate that cannot fit its item's development range. Show aggregate over-allocation warnings for competing assignments; do not promise that overlapping date ranges reserve the same hours twice.
- Keep manually planned dates separate from the existing forecast. Add the planned start as an earliest scheduling boundary and compare forecast finish with the development deadline. A forecast beyond development is shown as at risk, without moving the sprint or extending development into QA.
- QA and deployment are fixed sprint phases with no per-subtask planned date fields. Existing QA timers, issue tracking, rework logs, and submissions continue to operate. Dates do not prevent a developer fixing bugs during QA or late work being recorded.

## Access rules

- Admin: all projects and all tasks, with existing administrative actions.
- Developer/member: assigned projects and work items assigned to that developer only. Assignment must still be to a project member.
- QA: assigned projects and the work needed for the existing QA workflow; preserve the existing prohibition on testing one's own submissions. A dual member/QA role retains QA access within its assigned projects.
- For an assigned subtask whose parent belongs to someone else, return only minimal parent context (ID/title for grouping). Do not expose the parent's description, comments, submissions, time logs, or other developers' subtasks.
- If a developer owns a task with children assigned to other developers, return only that developer's accessible child records. Do not reveal hidden child details through roll-ups or reports; mark such views as showing their work.
- Enforce visibility in server queries and direct item actions, including details, comments, issues, proposals, dependency actions, and time-entry requests. Do not depend on hidden buttons.
- Filter project lists, boards, timelines, report rows, issue lists, change-request content, baseline item data, and task detail responses before returning them to non-admin clients. Keep project-level dates and sprint phase dates visible to project members, but compute developer work statistics from visible work.
- Admin-only exports, workload, approvals, and team reports keep their existing admin gates. Existing dependency notifications can retain the minimal context necessary for the named provider to fulfill the request; they do not grant access to the requester's private task.
- Do not expose global requester suggestions or hidden task titles as an incidental side effect of the new views.

## User interface

```text
Project
  Sprints   List   Board   Timeline   Issues   Changes   Report

  Sprint 1 · 30 Nov – 11 Dec · Development
  Dev: 30 Nov – 7 Dec | QA + fixes: 8–10 Dec | Deploy: 11 Dec
    Task: Account setup         30 Nov – 3 Dec
      Subtask: API              30 Nov – 1 Dec
      Subtask: Form               2 Dec – 3 Dec

  [Create sprint — admin]       [Add task to selected sprint — admin]
```

- Add a Sprints tab with create/edit controls for admins, phase summaries, progress, and grouped tasks/subtasks. Provide a sprint filter for existing list, board, and timeline views.
- Show the sprint picker on task creation, including change requests and dependency conversion. Subtask forms show inherited sprint and bounded development date inputs.
- Item details show sprint, development dates, and the relevant fixed QA/deployment phases. Parent dates are a read-only roll-up once subtasks exist.
- Use existing accessible dialogs, labels, errors, loading states, and responsive styles. Empty states explain the next action, including creating a sprint before adding a task.

## Dummy-data reset

- Provide a separate, explicitly invoked database reset command for the project's configured database. Do not clear data on application startup, during a build, or as a side effect of a schema update.
- Proposed reset scope: remove dummy project/work records and their dependent data (projects, sprints, work items, time logs, submissions, issues, dependencies, comments, activity, baselines, change requests, time corrections, and notifications). Preserve user accounts, login credentials, sessions, app settings, leave/holiday configuration, and push subscriptions so the administrator can immediately set up the real projects and team.
- Audit history remains available and records the reset; do not erase the record of administrative actions.
- Make the reset scope reviewable with a dry run showing database name and collection counts, without printing connection credentials. Require an explicit confirmation argument for the destructive command.
- The application implementation and verification do not require clearing a live database. Perform the destructive reset only when the user explicitly requests execution against the reviewed database and scope.

## Non-goals

- No migration or compatibility UI for dummy tasks outside sprints, and no new dependencies.
- No new DevOps role, deployment automation, CI/CD integrations, or new QA workflow.
- No stakeholder accounts, sprint velocity analytics, recurring sprint automation, or automatic splitting/moving of late work.
- No guarantee of meeting a date: validate the plan, show incomplete schedules and capacity risk, and preserve truthful forecasts.

## Verification strategy

- Calendar domain tests: exact 6/3/1 split, weekends, shared holidays, month/year boundaries, invalid starts, immutable snapshots, and phase boundaries.
- Hierarchy/action tests: project/sprint/parent identity, required sprint on every task-creation path, inherited sprint, proposals, invalid/missing memberships, movement validation, date edits, and Remaining work behavior.
- Timeline tests: date validation, capacity including personal leave, incomplete plans, approved-only roll-ups, no parent/child double counting, and forecast risk beyond day six.
- Authorization tests: developer A cannot read or mutate developer B's work through direct calls, lists, reports, comments, issues, or related-item payloads; admin access and legitimate QA access still work.
- Component tests: sprint creation preview, task sprint selection, bounded subtask dates, inherited sprint, grouped display, filters, errors, and developer-only results.
- Reset tests: dry run does not mutate data; execution requires an explicit confirmation argument; only the documented project/work collections are cleared and accounts/settings remain intact.
- Observe each new behavioral test fail for the expected missing behavior before adding its implementation. Run focused checks during each cycle, then the full test suite, typecheck, lint, and production build.

Baseline inspection: `npm test` passed on 24 November 2026: 66 files, 386 tests. Existing Vite configuration/performance notices were printed.
