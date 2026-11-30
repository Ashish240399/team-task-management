# Sprint tracking Excel export — revised after user feedback

The user replaced the original five-sheet report with one simple Excel tracking table, and explicitly requested start/end dates for both Project and Sprint.

## Current workbook

One **Sprint Tasks** worksheet. Row 1 has these 11 columns; all subsequent rows contain task/subtask data, never a key/value summary:

| Project Name | Project Start Date | Project End Date | Sprint | Sprint Start Date | Sprint End Date | Tasks | Developer worked on | Estimated time(hr) | Completed time(hr) | Status of the Task |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

- Show project and sprint metadata once: vertically merge each of A:F across all task rows. Keep the native Excel table and filters in G:K, excluding merged cells because Excel tables cannot contain them. Single-task exports need no merges; empty exports retain the headings.
- Project End Date is the stored project deadline. Sprint End Date is its final committed working date, including QA and deployment allocations. Dates use real Excel date cells without shifting calendar dates.
- Each task and subtask is a separate row. Subtasks follow their parent, prefixed with an arrow and outlined for readability. Preserve all current work items, including unassigned/unstarted and proposed work; proposed rows are identified in Status.
- Developer worked on uses recorded approved development/rework participation and developer submissions, including zero-hour handover submitters. Do not substitute the current assignee or QA-only testers for actual developer participation. Keep duplicate names distinguishable.
- Estimated time is numeric. Parent estimates are blank when approved subtasks already account for the estimate; their child estimates appear on the child rows. Completed time is each item's approved closed development and rework hours recorded so far. Parent historical logs count on the parent, never again on its subtasks. This makes the hours column additive without duplicate rollups.
- Keep status consistent with the project screen, including derived parent states. Use readable status labels. No extra technical columns, hidden history sheets or summary metadata.
- Use a styled Excel table with filters, wrapped headings/text, sensible column widths and a frozen heading row. Empty sprints keep the same headings. Preserve safe literal user text and filenames.

## Access and source data

Keep Download Excel on each project sprint for Admin and Product Manager only, including empty, future and completed sprints. Verify project/sprint identity at the existing authenticated endpoint. Continue using one read-only MongoDB snapshot scoped to the selected project's current sprint items. Historical logs outside the sprint calendar remain part of those items' recorded time. Pending/rejected and open timers do not inflate completed hours. Do not change work, timers, credentials or Assistant access.

## Validation and delivery

Use TDD with raw saved-XML schema-order checks and real XLSX round trips for merged metadata outside the native task table, exact headers/data alignment, date cells, numeric hours, hierarchy, additive totals, actual developer attribution and empty sprints. Preserve authorization and snapshot tests, run full tests/typecheck/lint/build, obtain independent review, then use the established feature → dev → main live release flow.
