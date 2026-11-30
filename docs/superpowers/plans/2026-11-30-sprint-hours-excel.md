# Sprint Hours Excel Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task with TDD and independent final review.

**Goal:** Download a complete sprint tracking workbook for PMs and Admins.

**Architecture:** A pure report calculation module consumes a scoped read-only database snapshot; an ExcelJS writer formats five sheets; an authenticated GET endpoint serves the bytes; each sprint card exposes a role-restricted download button.

**Tech Stack:** Existing Next.js, Mongoose, ExcelJS, Vitest and Testing Library. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-30-sprint-hours-excel-design.md` (approved).

## Global Constraints

- Admin and PM only, global project visibility; no writes or Assistant dependency.
- Export current sprint members and all their surviving history, including work outside calendar dates.
- Count source logs once; committed executable estimates once; separate approved, pending, rejected and running time.
- Preserve all statuses, unassigned pickup, handovers, QA, missing users and missing completion evidence.
- Five readable XLSX sheets with numeric hours, timezone-labeled dates, filters and frozen headings.

## Review Focus

- Historic parent time plus subtask rollups cannot inflate sprint totals.
- Current assignee is not completion evidence; reopened tasks and later overrides invalidate earlier attribution.
- Running snapshots cap expired timers without writing or calling maintenance routines.
- Foreign project/sprint/items and credentials must never enter the workbook.
- Empty sprints and inactive/missing contributors remain downloadable and understandable.

### Task 1: Report calculations and workbook

**Files:** create `src/lib/domain/sprint-hours.ts`, `src/server/sprint-export-workbook.ts` and adjacent tests.
**Interfaces:** `buildSprintHoursReport(input: SprintHoursInput)` derives typed sheet records; `buildSprintWorkbook(input: SprintHoursInput): Promise<Buffer>` returns an XLSX.

- [x] Write failing tests covering hour categories, status labels, unassigned and multi-person history, completion sources, rollups, timestamps and empty sprints.
- [x] Run tests and confirm expected failures.
- [x] Implement calculations and five-sheet writer with safe filenames/cell text and readable formatting.
- [x] Verify real XLSX round trips and focused tests pass.

### Task 2: Scoped read-only endpoint

**Files:** create `src/server/sprint-export-data.ts`, `src/app/api/projects/[projectId]/sprints/[sprintId]/export/route.ts` and adjacent tests.
**Interfaces:** `loadSprintExport(user, projectId, sprintId): Promise<SprintHoursInput>` authorizes and reads only relevant records.

- [x] Write failing query/service and route tests for roles, mismatch/not found, safe projections, historical users, no writes and download headers.
- [x] Confirm failures, implement snapshot loading and no-store XLSX response, then rerun tests.

### Task 3: Download UI

**Files:** create `src/components/projects/sprint-export-button.tsx` and tests; modify `project-sprints.tsx`, `project-view.tsx` and their tests.

- [x] Write failing tests for PM/Admin-only availability, one button per sprint including empty sprints, progress, successful download and friendly errors.
- [x] Confirm failures, implement authenticated download with busy state and safe cleanup, rerun tests.

### Task 4: Verify and release

- [x] Run full suite, typecheck, lint, build and diff check; get an independent final review and fix findings with regression tests.
- [x] Document export semantics and account access in README.
- [ ] Push feature, merge to dev, release dev to main and verify Vercel production alias serves the new commit.

## Execution record

- Implemented on `codex/sprint-hours-excel` using observed failing tests before report, XLSX, endpoint and UI implementation. Existing attachments and outputs were left untouched.
- Workbook round trips verify five sheets, typed numeric hours and local dates, filters/frozen headers, empty sprints, and literal formula-like input.
- Independent review findings were fixed with RED→GREEN regressions: one read-only MongoDB snapshot/session; closed recorded dates separate from running starts; effective parent state aligned with project views plus separate override evidence; ID-based contributor identity including zero-hour submitters and duplicate names.
- Historical parent logs and concurrent timers retain app accounting; pending/rejected/open time and stored delivery snapshots remain separate. Deleted history and expired completion evidence are explained in the workbook and README.
- Final local verification: 173 test files and 1,786 tests passed; typecheck, lint, production build, and diff check passed.
- Release step is pending at the time of this implementation commit; use the established feature → dev → main flow and verify the production alias.
