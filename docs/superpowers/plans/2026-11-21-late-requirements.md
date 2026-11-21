# Late Requirements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record who requested each project/task and when, tag late work (stakeholder vs missed-by-me), summarise late work per project, and offer "Extend deadline" from a change request.

**Architecture:** Pure rules in `src/lib/domain/origin.ts` (defaults, legacy fallback, summary) are unit-tested; Mongoose fields + Zod schemas carry the data; existing forms (item form, project form, CR editor) gain a shared `RequestFields` component; display via `OriginTag` and a `LateWorkSummary` card.

**Tech Stack:** Next.js 15, Mongoose, Zod, Vitest + Testing Library, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-11-21-late-requirements-design.md`

## Global Constraints
- Origin values exactly: `original` | `late_stakeholder` | `late_missed`. Labels: "Original (PRD)", "Late — stakeholder", "Late — missed by me".
- Default origin: `original` while project status is `planning`; `late_stakeholder` otherwise.
- `requestedBy` is free text (trimmed, 1–80 chars); default = admin's name. `requestedAt` default = now; may not be in the future.
- Legacy items: origin = `late_stakeholder` if `addedViaCrId` else `original`; requestedBy = admin name; requestedAt = createdAt.
- Member-proposed subtasks → `late_missed`, requested by proposer. Tasks from a dependency → `late_missed`, requested by admin.
- Summary hours use estimates; logged shown alongside.

## Review Focus
- Requested-on typed as a future date → rejected with "Requested on can't be in the future".
- A requester name with odd spacing/case ("rahul ", "Rahul") → grouped as one person in the summary.
- Old items with no origin fields → still shown and summarised (legacy fallback), never crash.
- CR with only re-estimates (no added items) → still records requester; summary counts only added items.
- Project with no late work → summary shows a calm empty state, 0%.

---

### Task 1: Origin rules (pure)

**Files:** Create `src/lib/domain/origin.ts`, Test `src/lib/domain/origin.test.ts`

**Interfaces — Produces:**
- `type Origin = "original" | "late_stakeholder" | "late_missed"`, `ORIGIN_LABEL: Record<Origin,string>`
- `defaultOrigin(projectStatus: string): Origin`
- `resolveOrigin(item: { origin?: Origin|null; addedViaCrId?: unknown; requestedBy?: string|null; requestedAt?: Date|string|null; createdAt: Date|string }, adminName: string): { origin: Origin; requestedBy: string; requestedAt: string }`
- `lateSummary(items: { origin: Origin; requestedBy: string; estimateHours: number; loggedMin: number }[]): { totalHours: number; lateHours: number; latePct: number; byRequester: { name: string; origin: Origin; items: number; hours: number; loggedMin: number }[] }` — groups late items by `origin` + case-insensitive trimmed name (display the first spelling), sorted by hours desc.

- [ ] Tests: `defaultOrigin("planning")==="original"`, `defaultOrigin("active")==="late_stakeholder"`; legacy resolve with/without `addedViaCrId`; explicit values kept; summary groups "Rahul"/"rahul " together, separates late_missed, latePct rounds, empty → `{0,0,0,[]}`.
- [ ] Run `npx vitest run src/lib/domain/origin.test.ts` → FAIL (module missing); implement; → PASS; commit.

### Task 2: Validation

**Files:** Modify `src/lib/validation.ts`, Test `src/lib/validation3.test.ts`

**Produces:** `requestFields` Zod object `{ origin, requestedBy, requestedAt }` (requestedAt ISO datetime string, refine not after now+1 min, message "Requested on can't be in the future"); merged into `itemSchema` (optional — server fills defaults), `projectSchema` (optional), `changeRequestSchema` (required).

- [ ] Tests: future date rejected with that message; blank requestedBy rejected in CR; item without fields still valid. Red → implement → green → commit.

### Task 3: Data + server

**Files:** Modify `src/server/models.ts`, `src/app/actions/items.ts`, `src/app/actions/projects.ts`, `src/app/actions/planning.ts`, `src/app/actions/admin.ts` (convert dep), `src/server/queries.ts`, `src/server/insights.ts`

- WorkItem + Project + ChangeRequest get `origin`, `requestedBy`, `requestedAt` (Project: no origin).
- create/update item: fill defaults via `defaultOrigin(project.status)` and admin name; subtask defaults copied from parent. Audit changes.
- applyChangeRequest: stamps CR fields on CR doc and on every added item.
- proposeSubtask → `late_missed`, proposer name; approve keeps. convertDependency → `late_missed`, admin name.
- `ItemRow` gains `origin`, `requestedBy`, `requestedAt` (resolved via `resolveOrigin`); `projectReport` returns `late: ReturnType<typeof lateSummary>`; `projectPlan` CRs include requester fields; new `knownRequesters(): string[]` (distinct names, for suggestions).
- [ ] `npx tsc --noEmit` clean; full `npx vitest run` green; commit.

### Task 4: UI

**Files:** Create `src/components/projects/request-fields.tsx`, `src/components/origin-tag.tsx`, `src/components/projects/late-work-summary.tsx`; Modify item-form, project-form, change-request-dialog, project-view (rows, board, header stat), project-report, project-changes, item-drawer.

- `RequestFields({ value, onChange, suggestions, showOrigin })` — Type radio (3 options), Requested by input with `<datalist>`, Requested on `datetime-local` (max = now).
- `OriginTag({ origin, requestedBy })` → nothing for original; "Late · Rahul" / "Late · missed".
- `LateWorkSummary({ late })` on Report tab + header card "Late work X% of scope".
- CR dialog: request fields above changes; when preview `after.finish > deadline` show **Extend deadline** → `DateChangeDialog` with reason `Late requirements: <title> — requested by <name>, <date>`.
- Drawer: "Requested by … · date · type"; admin edit through item form.
- [ ] Component test `src/components/projects/request-fields.test.tsx`: renders 3 types, typing a name calls onChange, future date not selectable (`max` attr). Red → green.
- [ ] lint, typecheck, build; commit.

### Task 5: Ship
- [ ] Push branch → `dev` → `main`; confirm Vercel production deployment READY and `/login` returns 200.
