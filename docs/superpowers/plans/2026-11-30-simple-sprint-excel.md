# Simple sprint Excel table revision

The user explicitly replaced the earlier five-sheet design with a column-based tracking table, then added project and sprint start/end dates. No further design approval is required for this requested revision.

## Contract

One worksheet, **Sprint Tasks**, with these columns in order:

1. Project Name
2. Project Start Date
3. Project End Date (project deadline)
4. Sprint
5. Sprint Start Date
6. Sprint End Date (last committed working day, including QA/deployment)
7. Tasks
8. Developer worked on
9. Estimated time(hr)
10. Completed time(hr)
11. Status of the Task

Rows contain task/subtask data directly. Subtasks immediately follow their parent with an arrow and outline indentation. Actual developers come from approved development/rework logs and developer submission records, including handovers. Completed time is approved closed development + rework hours recorded so far. Each row contributes only its own hours; approved subtask estimates replace the parent's duplicate estimate (blank on the parent). Proposed work is visibly labeled in Status. No key/value summary, extra sheets, or internal IDs.

## TDD and release

- [x] Replace workbook round-trip tests with the exact table contract, calendar dates, numeric hours, literal user text, hierarchy, hours counted once, developer attribution, proposal/unstarted rows and empty sprints.
- [x] Observe expected failures against the five-sheet export.
- [x] Implement the smaller workbook writer and add project dates to the existing read-only snapshot.
- [x] Run focused/full tests, typecheck, lint and production build, then independent review.
- [ ] Push, merge feature to dev and release main; verify Vercel production alias.

## Verification evidence

The revised contract first failed against the old five-sheet writer, then passed after implementation. Independent review identified parent-above-child outline controls and orphan grouping; both received failing regression tests before their fixes. Final checks: 173 test files and 1,790 tests passed; typecheck, ESLint, production build and whitespace checks passed. Release is pending at this commit.
