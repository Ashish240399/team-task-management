# Product Manager Read-only Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Provide a shareable Product Manager login with all business views, no writes, and no Assistant.

**Architecture:** Add an exclusive `product_manager` role. Keep administration distinct from global business visibility, authorize business mutations at server boundaries, and pass explicit read-only state to shared screens.

**Tech Stack:** Existing Next.js, React, Mongoose, Zod, Vitest and Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-30-product-manager-read-only-design.md`

## Global Constraints

- Use TDD and existing patterns; no new dependencies.
- PM must see all business views without project membership.
- Assistant and credentials stay admin-only; no live deployment or database changes.

## Review Focus

- Mixed roles must not grant PM write permissions.
- Shared detail actions must remain readable while mutation actions reject PM.
- Mobile menus and direct URLs must enforce Assistant exclusion.
- Comments, dependency actions, issue controls and report corrections must be read-only.
- Query filters and nested activity must preserve admin-level business visibility without credential leakage.

### Task 1: Role and account validation

**Files:** permissions.ts and its tests, validation.ts and validation tests, models.ts, users-view.tsx and its tests.
**Interfaces:** `isReadOnly({roles})`, `canViewAll({roles})` distinguish PM visibility from `isAdmin`.

- [x] Add failing tests for global viewing, denied work/QA including mixed roles, and exclusive PM account validation.
- [x] Run focused Vitest tests and confirm missing-role behavior fails.
- [x] Implement role helpers, schema/model support and account role selection.
- [x] Run focused tests and typecheck.

### Task 2: Server authorization and query visibility

**Files:** auth.ts/tests, action files/tests, item-access.ts, queries.ts, insights.ts, app pages.
**Interfaces:** `requireBusinessPage()` allows admin and PM; `actor()` rejects PM by default; read actions explicitly use `actor({ allowReadOnly: true })`.

- [x] Add failing tests for PM page access, denied mutations, allowed detail reads, project/item/report visibility and Assistant denial.
- [x] Confirm tests fail for missing permission behavior.
- [x] Implement explicit read and write guards, replace read-only admin filters with global-view checks, and keep Assistant/credentials on admin guards.
- [x] Run focused server/action/route tests.

### Task 3: Read-only navigation and screens

**Files:** app-shell.tsx, app pages, shared project/work/report/team/settings components and their tests.
**Interfaces:** Explicit `readOnly` props remove mutations while preserving navigation, filters and details.

- [x] Add failing UI tests for PM navigation, no Assistant on desktop/mobile, role selection, and representative mutation controls.
- [x] Run tests and confirm expected failures.
- [x] Implement PM landing page, read-only badge, all business tabs and read-only controls.
- [x] Run focused UI tests.

### Task 4: Verification and handoff

- [x] Review all action/API boundaries and nested controls against the spec.
- [x] Run full `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` where configuration permits.
- [x] Review the final diff and document account creation instructions and any validation limits.


## Execution record

- Implemented on `codex/product-manager-read-only` in the existing workspace; pre-existing attachments and outputs were preserved.
- Baseline: 159 test files, 1,686 tests passing. Role, authorization, navigation, business-page access and read-only controls were implemented through observed RED→GREEN cycles.
- Authorization uses the existing `actor()` as the default mutation guard; only detail/timer-state/unread-count reads explicitly opt into read-only actors. This covers existing mutation callers without changing each action's authentication API.
- An independent Superpowers review checked the full working diff. Its actionable findings were addressed: compact push controls, proposal summaries, cross-tester QA failures, observer report inclusion and dependency-provider eligibility. Username copying, direct profile links and Dashboard setup copy were also corrected within the approved read-only UI scope.
- Historical PM timers are not processed by page reads; PM observers do not add delivery capacity. Historical logged activity remains visible in reports, and explicit profile report views remain available.
- Final verification: `npm test` — 168 files and 1,750 tests passed; `npm run typecheck`, `npm run lint`, `npm run build`, and `git diff --check` passed.
- Changes remain local for review. No live deployment, production database change, or account provisioning was performed. Account creation and sharing steps are documented in README.md.
