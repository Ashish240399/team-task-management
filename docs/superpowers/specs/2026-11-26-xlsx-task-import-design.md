# Admin XLSX task import

## Intent
Allow an administrator to create multiple tasks from a documented Excel workbook, from a project or inside the Admin Assistant. Preserve existing task planning, authorization, audit, activity and notification rules. Use test-driven development and verify the finished flow.

## Approaches
1. Client-side parsing and individual task calls: simple, but exposes parsing differences and risks partial imports.
2. Shared server-side validation, preview and atomic batch creation (recommended): one contract and transaction for both entry points; errors identify the Excel row and field.
3. Background import jobs: useful for very large datasets but unnecessary for bounded team planning imports.

The implementation choice is approach 2. No existing task data is overwritten. No schema migration or new infrastructure is required. A maintained XLSX library may be added as a focused dependency; confirm its suitability before selection.

## Approved storage constraint
The user approved this design on 2026-11-26 with the explicit constraint that the XLSX file must never be saved to the database. Uploaded bytes are parsed in request memory and discarded. No binary workbook, base64 file, original archive, or filesystem upload is retained. Only normalized task fields and expiring import metadata may be stored for review and idempotency; remove draft rows after success or cancellation.

## Workbook contract
Import into one existing project selected in the application or resolved in Assistant chat. The workbook contains a Tasks sheet with exact headers and one task per nonblank row. Required columns: Title, Sprint, Assignee Username, Estimate Hours, Development Start, Development Finish. Optional columns: Description, Priority, QA Required, Origin, Requested By, Requested At. All template headers remain present even when optional values are blank. Defaults: medium priority, QA required, original scope, current admin requester and current request timestamp.

Sprint resolves by its exact project-local name; assignee resolves by unique username and must be an active developer belonging to that project. Ambiguous or unknown records are errors. Calendar dates are YYYY-MM-DD; actual Excel date cells may also be normalized. Estimate uses 0.25-hour increments through 500 hours, subject to existing schedule capacity checks. Priority and origin use existing application enums; QA Required accepts explicit true/false or yes/no. Requested At accepts a documented timestamp/date and is validated against existing rules.

Download a project-aware workbook with empty Tasks input, Instructions, Examples (never imported), and reference lists of project sprints/developers. Include readable widths, frozen headers, date/number formats and validation lists where supported. Do not insert sample tasks into the import sheet.

## Upload, review and execution
Project page provides Import XLSX alongside Add task. Select a workbook, validate on the server, show row-level errors or a preview of all normalized tasks, and explicitly confirm. Invalid batches create zero tasks. Invalid file type, corrupt content, formulas in import cells, unexpected/missing headers, empty workbooks, duplicate rows and oversized input are rejected with actionable errors. Limits: 2 MiB compressed file and 200 task rows, plus archive expansion limits appropriate to the chosen parser.

Persist a short-lived server-owned import draft bound to admin and session, with a content digest and confirmed result. Confirmation uses the owned draft identifier, revalidates current project, sprint, user and schedule state, and creates tasks atomically using existing task creation business rules. A failure rolls back the whole batch; notifications are deferred until commit. A repeated confirmation returns the original result and cannot duplicate tasks. Reject exact task duplicates in the same project/sprint with guidance. Expired, foreign-session and stale drafts cannot execute without review. Preview is read-only.

## Assistant
Register import as a supported browser-assisted operation with projectId resolved through existing tools. Its command card hosts the same template/upload/preview/confirm component, so the admin can finish inside chat. XLSX bytes and full task descriptions are not sent to the language model. All import mutations still require explicit browser review and confirmation. Mark the chat action completed only after the server records successful creation; cancellation creates no tasks. Avoid placing large task arrays into existing bounded assistant command messages.

## Scope boundaries
Create top-level tasks only; no edits, subtask hierarchy, dependency wiring, status changes, sprint creation or new users via the spreadsheet. These require existing application workflows. Existing task capacity semantics are preserved rather than redesigned. No production database is modified for testing. Use an isolated disposable database for browser/integration tests if available; otherwise report that limitation explicitly.

## Verification
Start with existing full-suite baseline. Add failing tests before each implementation slice: workbook roundtrip and input edge cases; record resolution and authorization; preview has no writes; all-or-nothing execution; retry/duplicate prevention; expiry and stale-state checks; project and Assistant UI interactions; endpoint request boundaries. Run full Vitest suite, typecheck, lint and production build. Exercise template download, workbook upload, error correction, review, confirmation and resulting tasks through Playwright/browser against isolated test services when feasible. Review security and regressions before delivery. No claim of absolute absence of bugs.
