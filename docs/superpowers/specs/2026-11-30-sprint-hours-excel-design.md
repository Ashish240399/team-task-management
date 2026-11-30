# Sprint man-hour tracking Excel export

## Intent

Product Managers and Admins need a downloadable Excel workbook for each project sprint to track every task and subtask, planned and actual person-hours, current status, dates, contributors, submissions and completion evidence.

## Approach

Add **Download Excel** to each sprint card on the project's Sprints tab. Generate a real `.xlsx` workbook on the server using the existing ExcelJS dependency. This is the recommended implementation choice: client-only exports lack the complete time and delivery history, and CSV cannot provide the multiple sheets and typed numeric/date columns required for a usable tracking workbook.

## Workbook

One file per sprint, named with project code and sprint name, containing:

1. **Sprint summary** — project and sprint identity, dates and Development/QA/Deployment allocations, export time and timezone, task/subtask/status counts, committed planned hours, approved Dev/Rework/QA hours, pending and rejected hours separately, running time separately, and development variance (approved Dev + Rework minus committed development estimate). QA has no estimate field and must remain separate from development variance. Explain how totals and live time are calculated.
2. **Work items** — task/subtask IDs and hierarchy, titles/descriptions, assignee, contributors, priority/status/proposal state, planned development dates and hours, actual first work start and last recorded work end, recorded completion date and completion actor where supported by history, latest submission date and developer, QA result/tester/date, and Dev/Rework/QA/total hours. Distinguish recorded hours on an item from parent rollups, so consumers can avoid adding both. Include unstarted, unassigned, proposed and completed surviving rows rather than hiding them. Export every current app status as its readable label: To Do, In Progress, Paused, Blocked, Ready for QA, In QA, QA Failed, Done and Ready for prod. Unstarted tasks remain present with blank start/completion dates.
3. **People totals** — each contributor's approved Dev/Rework/QA/total hours in the sprint; pending/rejected and active timer hours separately. Use actual log ownership rather than assigning all hours to the current task assignee.
4. **Time logs** — every time segment for the sprint's work items, with task and parent identity, person, work date, start/end, category, source (timer/manual), approval state, recorded duration, snapshot running duration, pause/manual reason, submission number, auto-pause and review flags. Include pending and rejected logs for traceability without including them in approved totals.
5. **Delivery history** — all submissions and their developers/dates, submission number, stored development-hour snapshot, QA requirement/result/tester/date/reason and stored QA-hour snapshot, notes/fix descriptions and commit links. Snapshot hours may differ from current approved-log totals after approval/correction; do not aggregate them into actual totals. This distinguishes development submission from final QA acceptance or an admin status override.

## Accuracy

- Treat the download as a read-only snapshot of the selected sprint's current work membership. Include all historical logs and submissions belonging to those items, including work outside the sprint's calendar; clearly document this basis. Do not silently truncate history or filter it down to the viewer's assignments.
- Work items have no cancelled status; projects can be cancelled, and their surviving sprint data remains exportable. Deleted work and rejected proposals have been removed from storage and cannot be reconstructed. Moving an item moves its surviving history into its current sprint's export. Explain these limits in the workbook.
- Include historical contributors even when they have left the project or their account is inactive. If a person is missing, retain their ID and mark the name unavailable.
- Support the existing **Take & start** workflow: a project developer can pick up approved, unassigned To Do work, after which the task is assigned to them. The export must report actual workers from time logs, developers from submission records and completion actors from recorded evidence, rather than assuming the task was assigned in advance. Cover unassigned → pickup → handover → submission/QA in tests; unfinished unassigned work stays visible with blank actual-work and completion fields.
- Attribute completion only from the current terminal transition and recorded evidence. Label the attribution source (no-QA submission, QA acceptance, admin override or derived parent); an older submission must not be reused as evidence for a later override. Do not guess that the assignee completed the work. If attribution is absent or expired (audit records expire after 180 days), say **Not recorded**. Parent completion is derived from subtasks and must be labeled accordingly; its stored timestamp can change when recomputed. Reopened/incomplete items must not carry a current completion claim.
- Approved closed logs form recorded actual hours and actual first/last work dates; pending/rejected entries remain separate and do not alter those dates. Approved running logs contribute a separate snapshot start/live duration where applicable. Calculate running time at one export timestamp, applying the same configured auto-pause cutoff as the app, without changing logs, tasks, or sessions.
- Parent estimates and rollups must not inflate sprint totals. Count each source time log once and committed executable estimates once. Numeric hours remain numeric in Excel; timestamps use the app timezone, named in the workbook. Preserve overlap accounting: independently recorded concurrent timers are summed as in existing reports.
- Render user-provided titles, descriptions and names as literal cell text, never spreadsheet formulas. Use readable headers, filters, frozen headings, wrapped long text, sensible column widths and safe filenames.

## Access and user flow

- Both Admin and Product Manager can download every project's sprint without project membership. Other roles and signed-out users cannot access the export endpoint, including direct requests.
- Verify that project and sprint exist and that the sprint belongs to the requested project. Return a clear error for missing/mismatched records. Scope all reads to those work items and the project.
- The button shows download progress, prevents repeat clicks while busy, handles expired sessions through existing client behavior, and reports failed downloads clearly. It remains available for empty, future and completed sprints.
- Do not expose passwords, sessions, Assistant data or unrelated project records. Export must not require Assistant access and must not call mutation actors or timer-maintenance routines.

## Validation and delivery

Use TDD for workbook calculations and real XLSX round trips, endpoint authorization/scope/response headers, and PM/Admin-only button visibility and download behavior. Include empty sprints, subtasks and historic parent logs, several contributors, QA/rework, pending/rejected/manual entries, running and expired timers, missing users, reopened tasks and missing completion evidence. Run the full test suite, typecheck, lint and build, then independent review. Follow the established feature → dev → main release flow and verify production deployment, consistent with the user's instruction to deliver this PM workflow on the live URL.
