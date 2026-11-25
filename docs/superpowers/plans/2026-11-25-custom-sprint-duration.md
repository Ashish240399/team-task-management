# Custom Sprint Duration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Admins can create custom-duration sprints and team allocations through the form and Assistant.
**Architecture:** Extend the existing shared sprint domain, persist explicit allocation metadata with backward-compatible defaults, and pass that metadata through every scheduling consumer. Both creation paths keep the existing server validation boundary.
**Tech Stack:** Next.js, TypeScript, Mongoose, Zod, Vitest, Testing Library.
**Spec:** docs/superpowers/specs/2026-11-25-custom-sprint-duration-design.md

## Global Constraints
- Ten working days remains fixed at 6 Development / 3 QA / 1 Deployment.
- Other durations use explicit nonnegative integer allocations totalling the duration; zero omits a team phase.
- Preserve shared calendar snapshots, project bounds, overlap rules, committed schedules, admin authorization and Assistant confirmation.
- Work in the current checkout as approved. The user subsequently authorized pushing to main and testing the Vercel production deployment.

## Review Focus
- Legacy records without allocation metadata retain 6/3/1 behavior (Task 1).
- Zero-day phases never produce invalid dates or scheduling options (Tasks 1 and 3).
- Shrinking a development window cannot silently retain or shift invalid work (Task 2).
- Assistant edits must hydrate existing custom allocations and invalidate previews when allocations change (Task 4).
- Short-sprint overlap checks and next-start defaults must use the actual last date (Tasks 2 and 3).

### Task 1: Shared calendar and persisted validation
**Files:** src/lib/domain/sprints.ts, src/lib/domain/sprints.test.ts, src/lib/validation.ts, src/server/models.ts, src/server/sprint-model.test.ts.
**Interfaces:** Add SprintAllocation { developmentDays, qaDays, deploymentDays }, optional allocation metadata on SprintRow, durationDays in sprint input; extend domain helpers with optional allocation parameters while retaining legacy calls.
- [x] Write failing tests: 5 working days ends 2026-12-04, 4/1/0 phases end Development 2026-12-03 and QA 2026-12-04; 6-day custom allocation; omitted phases; invalid/missing/noninteger/negative allocation or duration; fixed 10-day split; invalid persisted snapshots.
- [x] Run the tests and verify expected failures.
- [x] Implement calendar generation, allocation validation, phase/range helpers, Zod and Mongoose validation. Keep existing default return behavior where possible; represent absent phase boundaries safely.
- [x] Run focused tests and require pass.

### Task 2: Server scheduling and work propagation
**Files:** src/server/sprints.ts, src/app/actions/sprints.ts, src/server/planning.ts, src/app/actions/items.ts and related tests.
**Interfaces:** validateSprintDraft consumes the shared sprint input; validateItemSchedule consumes sprint allocations; shifting validates source and target Development windows.
- [x] Write failing tests: save custom metadata and dates, preserve snapshots on name-only edits, detect short-sprint overlaps and project-bound violations, reject QA dates/capacity overflow, reject shrinking across committed work, accept safe shifts.
- [x] Run tests and verify expected failures.
- [x] Replace fixed date indices and six-day slices with shared helpers and pass allocations throughout server workflows.
- [x] Run server and action tests and require pass.

### Task 3: Admin forms and sprint displays
**Files:** src/components/projects/sprint-form.tsx, sprint-fields.tsx, project-sprints.tsx and their tests; src/components/work/proposal-forms.tsx, item-detail.tsx and callers.
**Interfaces:** Form submits durationDays and custom team allocations; SprintFields and proposal fields receive allocation metadata.
- [x] Write failing component tests: 5-day form with 4/1/0 preview and saved payload; invalid totals block save; returning to 10 resets to 6/3/1; custom task selectors expose only Development dates; cards show actual duration and omit absent phases; next sprint starts after actual last date.
- [x] Run tests and verify expected failures.
- [x] Add accessible duration/allocation inputs and dynamic previews; update scheduling selectors and all displayed phase dates.
- [x] Run component tests and require pass.

### Task 4: Assistant support and full verification
**Files:** src/server/assistant/operation-context.ts, operations-projects.ts and related tests; README.md.
**Interfaces:** Existing saveSprintAction operation uses extended shared schema; lookups, hydration, previews and fingerprints include duration and allocations.
- [x] Write failing tests: Assistant custom operation payload, required allocations, existing custom edit hydration, accurate 4/1/0 dated preview, allocation changes alter review fingerprint.
- [x] Run tests and verify expected failures.
- [x] Implement shared fields in Assistant context, preview only present phases, describe custom input in operation guidance and README.
- [x] Run npm test, npm run typecheck, npm run lint and npm run build; inspect results.
- [x] Review the whole change and resolve material findings using regression tests.
- [ ] Start the app if configured; in the authorized visible in-app browser log in, create/reload default and custom sprints, verify invalid allocations and custom task dates, create a custom sprint through Assistant confirmation, and clean up identified test records.

## Execution notes
Native execution in the current checkout was approved. The user subsequently requested pulling the latest dev first, then pushing the verified change to main and testing its Vercel production deployment. If local runtime configuration is absent, complete all independent development and report the exact missing setup needed for live testing.

Automated verification: 132 test files / 1420 tests passed; typecheck, lint and production build passed. Independent review findings were reproduced and fixed with regression tests. Live deployed verification is pending.
