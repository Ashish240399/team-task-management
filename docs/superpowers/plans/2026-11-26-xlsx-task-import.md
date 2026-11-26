# Admin XLSX Task Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Create tasks from a standard XLSX workbook on project pages and inside the Admin Assistant without storing the uploaded file.

**Architecture:** A server-only workbook boundary produces normalized rows. An owned, expiring normalized draft is reviewed and confirmed using one project planning transaction. Both entry points share browser controls, endpoint validation, and business rules.

**Tech Stack:** Next.js, TypeScript, Mongoose transactions, ExcelJS, bounded ZIP validation, Vitest/Testing Library, Playwright.

**Spec:** docs/superpowers/specs/2026-11-26-xlsx-task-import-design.md

## Global Constraints
- Never persist XLSX bytes, base64, original archives, uploaded files or workbook objects.
- Maximum 2 MiB compressed upload and 200 task rows; cap actual archive expansion at 16 MiB and archive entries at 1,000.
- Create top-level tasks only in one selected live project. Preserve existing task creation rules and capacity semantics.
- Preview creates no tasks. Commit all tasks atomically or none. Confirming the same draft twice returns the original result.
- Bind drafts to admin and session, expire previews after ten minutes, and remove normalized draft rows after success/cancel.
- Keep full spreadsheet rows and descriptions out of model messages. Commit and push are authorized for a PR targeting dev; do not merge or write to the production database.

## Review Focus
- Excel saves blank formatted rows; they must not create empty tasks or exhaust the row limit (Task 1).
- Dates must survive Excel numeric dates and UTC conversion without shifting a day (Task 1).
- Concurrent confirmations and a failure after an earlier task must never duplicate or partially create tasks (Task 2/5).
- Changed sprint calendars, leave, membership or duplicate existing tasks must block stale previews (Task 2).
- Assistant commands must not claim import success after only upload/preview or when cancelled (Task 4).

### Task 1: Workbook contract
**Files:** src/lib/task-import.ts; src/server/task-import/workbook.ts; workbook.test.ts; package.json/lock.
**Interfaces:** parseTaskWorkbook(bytes: Buffer): Promise<ImportRow[]>; buildTaskTemplate(references: TemplateReferences): Promise<Buffer>. Shared ImportRow/ImportIssue/ImportPreview/ImportReceipt types.
- [x] Write failing roundtrip, required headers, corrupt ZIP, formula, duplicate/blank rows, invalid enum/date/number and 200-row/2-MiB/16-MiB archive boundary tests.
- [x] Run npm test -- src/server/task-import/workbook.test.ts; verify missing module/behavior failure.
- [x] Add focused XLSX/ZIP dependencies and implement parser plus project-aware blank Tasks/Instructions/Examples/References workbook.
- [x] Run focused tests and typecheck; verify green.

### Task 2: Import service and persistence
**Files:** src/server/task-import/service.ts, models.ts, repository.ts, context.ts, runtime.ts and service.test.ts.
**Interfaces:** createTaskImportService(dependencies) exposes preview(projectId, rows, optionalAssistant), confirm(draftId), cancel(draftId). Identity, context, repository and transaction are injected; production adapter uses current admin session and original createItemAction.
- [x] Write failing tests for row resolution, no writes on invalid preview, duplicate input/existing tasks, foreign/expired drafts, stale context, atomic failure, repeat and concurrent confirmations, cancellation, and removal of draft rows after success.
- [x] Run focused tests and confirm red.
- [x] Implement normalized-only drafts, context fingerprint, transactional project lock/claim and original task creation calls. Reject failures inside outer transaction. Exclude import metadata from backup exports.
- [x] Run focused tests; verify green.

### Task 3: HTTP boundaries
**Files:** src/app/api/task-import/route.ts, template/route.ts and route tests; shared HTTP request helpers.
**Interfaces:** GET template?projectId=... downloads workbook; POST multipart projectId/file creates preview; PATCH JSON draftId/decision confirms or cancels. Optional Assistant conversation/command IDs are server checked.
- [x] Write failing tests for auth, origin/content-type, bounded body, invalid project/file, template headers, preview/confirm errors and no raw error leaks.
- [x] Run focused tests; confirm red.
- [x] Implement streaming request limit before multipart parsing and fresh session checks. Return no-store responses and safe attachment filename.
- [x] Run focused tests and typecheck; verify green.

### Task 4: Project and Assistant controls
**Files:** src/components/projects/task-import.tsx and tests; project-view.tsx/tests; assistant operation/command contracts/card and tests; assistant import adapter; README.
**Interfaces:** TaskImportPanel({projectId, assistant?, onComplete?}) shares template, upload, errors, preview, confirm and cancel. Assistant operation importTasksFromXlsx has browser kind xlsx; completion is recorded server-side only after import commit.
- [x] Write failing tests for valid upload/preview/confirm, errors prevent confirmation, file change invalidates preview, cancellation, pending duplicate-click prevention, and completed Assistant receipt.
- [x] Run focused tests; confirm red.
- [x] Implement accessible controls beside Add task and within Assistant command card. Register operation, preserve ownership and expiry and update chat receipt transactionally. Document format and storage behavior.
- [x] Run focused tests; verify green.

### Task 5: End-to-end verification and review
**Files:** integration/e2e fixtures and tests as needed, verification ledger.
- [x] Run full npm test, npm run typecheck, npm run lint and npm run build. Fix regressions with failing tests first.
- [x] Run isolated replica-set integration tests and Playwright for actual template download/edit/upload/error/confirm/task visibility. Never use production database or real model calls.
- [x] Perform independent whole-feature review; fix important findings with RED/GREEN tests.
- [x] Report exact checks, limitations and changed files. Leave worktree and branch unmerged and uncommitted.
