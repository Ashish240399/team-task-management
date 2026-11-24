# Sprint bug sheet fixes

**Goal:** Resolve the 18 entries in `docs/qa/2026-11-24-sprint-planning-bug-sheet.xlsx`, with regression evidence and truthful statuses.

**Architecture:** Keep the current sprint/domain/action/component boundaries. Preserve the existing uncommitted sprint implementation. Use independent file ownership for server, form, and display fixes, then integrate and review.

**Tech stack:** Next.js, React, TypeScript, Mongoose, Vitest, Testing Library.

**Specification:** The workbook's Bugs tab, IDs BUG-01 through BUG-18.

## Constraints and decisions

- Work in the provided `dev` checkout; preserve pre-existing changes. No commits, push, deployment, destructive reset, or database migration.
- Reproduce each code bug with a failing behavior test before fixing it. Documentation BUG-08 requires a documentation review.
- Retain transactional writes; document the replica-set prerequisite instead of weakening consistency.
- Put the sprint filter inside only the views it affects (BUG-04's explicitly accepted alternative); report/issues/changes remain project-wide.
- BUG-18: user confirmed developers should see safe admin activity on visible items. Keep hidden-item activity private.
- Set workbook status to Fixed only with evidence. Verified is reserved for a second-person QA pass.

## Review focus

- Unchanged child capacity must not prevent metadata edits; real sprint moves still validate capacity.
- Case-insensitive duplicate names, foreign/missing sprint deletes, proposals, and concurrent planning writes remain protected.
- Date choices skip weekends/holidays and preserve working-day offsets on sprint moves.
- Context parent rows never inherit child metadata; safe activity never reveals hidden child titles.
- Filter URL preserves other parameters and follows back/forward changes; project-wide views never imply sprint scope.

## Tasks / execution ledger

- [x] Server TDD: BUG-01, BUG-03, BUG-07 action, BUG-09; action/domain regressions.
- [x] Form TDD: BUG-02, BUG-06, BUG-07 UI, BUG-10 form hints, BUG-14, BUG-16 sprint picker.
- [x] Display TDD: BUG-05 tree/cards, BUG-10 CTA, BUG-11 sprint empty states, BUG-12 card counts, BUG-13, BUG-17.
- [x] Integration TDD: BUG-04 scoped filter, BUG-05 list, BUG-11 filtered list, BUG-12 filter counts, BUG-15 URL, BUG-16 filter picker, BUG-18 safe activity.
- [x] Documentation: BUG-08 replica-set setup.
- [x] Review integrated changes; run full tests, typecheck, lint, production build, diff whitespace check.
- [x] Update original workbook status/notes, preserve original QA evidence, verify exported cells and layout.

Baseline: `npm test` passed 451 tests across 77 files before changes.

## TDD evidence and final verification

- Server owner observed metadata edits fail under new leave, generic move errors, duplicate-name calls unexpectedly succeed, missing unique index, first-item-only date error, and missing delete action. Focused final run: 31 passing tests.
- Form owner observed 12 expected regressions before fixes, then deletion error precedence failure before its fix. Focused final run: 19 passing tests.
- Display owner observed 9 expected display failures plus 3 missing plural helper failures. Focused final run: 26 passing tests.
- Integration owner observed 9 ProjectView failures before fixes; final focused run passed. Activity tests first returned `Task updated.` for safe admin events, then passed after selective masking.
- Independent final reviewer identified an activity privacy bypass with a hidden blocker title containing a curly quote. A new regression reproduced the private suffix in the response; reconstruction validation now masks ambiguous text. A companion regression preserves fully visible blocker activity.
- Final `npm test`: **511 passed across 84 files**. Final `npm run lint`, `npm run build`, `npm run typecheck` (after build), and `git diff --check`: **passed**. An earlier concurrent typecheck/build run saw generated `.next/types` disappear while the build refreshed them; the standalone typecheck after build passed.
- Workbook: all 18 IDs have `Fixed` plus an explanation and test references in Notes / PR. The Notes column was widened for readability. All other cell values and all other ZIP package entries remain unchanged; native filtering, status validation, conditional formatting, and freeze panes were verified preserved. Original historical QA results remain intact.

## Limits and delivery state

No listed bug remains unresolved in code/documentation. BUG-08 is addressed by documenting the existing replica-set requirement rather than adding a standalone fallback. No live database index migration, reset, deployment, or role-by-role browser QA was performed. The unique name index is declared in the schema; existing database duplicates require review before index rollout. Workbook statuses are Fixed, not Verified, pending independent UI retest. Existing user work remains uncommitted and preserved in this checkout.
