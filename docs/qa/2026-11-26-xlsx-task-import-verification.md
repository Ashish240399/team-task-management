# XLSX task import verification — 2026-11-26

Worktree: `codex/TASK-029-xlsx-task-import`, based on `dev` at `1e94c0544ff4f6e00a39d206050262c3edf8bf59`. Prepared for a pull request targeting `dev`; commit and push were authorized after verification. The original checkout is unchanged.

## Storage requirement
The XLSX is parsed in request memory and never stored as a file, Buffer, workbook object, base64 or original archive. Only normalized task fields are saved in session-owned previews for up to ten minutes. Success and explicit cancellation unset those fields. Assistant cancellation removes all linked pending previews, including superseded uploads. Backups exclude import draft records.

## Automated evidence
- Initial baseline: 145 test files and 1,512 tests passed.
- Final full Vitest run: **153 test files / 1,590 tests passed**, exit 0.
- `npm run typecheck`: passed, exit 0.
- `npm run lint`: passed with no errors or warnings, exit 0.
- Production Next build: passed, including the final production build performed by the e2e harness.
- `git diff --check`: passed.
- TDD: contract/service/context/routes/UI/Assistant tests were run failing before implementation. Review/browser regressions were reproduced with failing tests before fixes.

## Real browser and database evidence
`npm run test:e2e:task-import` passed, exit 0. It builds the app, starts a disposable MongoDB 8.0.9 replica set and a local production server, and uses Chromium. Finally it stops the browser/server/database. No application database or external model was used.

Verified:
1. Real template download has an empty Tasks sheet and project-specific sprint/developer references.
2. Invalid assignee reports the Excel row and creates no task.
3. Editing the downloaded template, uploading, reviewing and confirming creates visible tasks with the correct QA field and preserved audit/activity/assignment notifications.
4. Concurrent confirmations return identical receipts and create exactly one task.
5. A database validator deliberately rejects the second task: the earlier task and every related write roll back, and the draft remains pending.
6. Leave changed after preview blocks stale confirmation.
7. A member cannot access admin import endpoints; cross-origin writes are rejected.
8. Assistant browser upload/review creates no task before confirmation. Confirmation creates the task and a success receipt in chat; audit rows carry the Assistant command ID. Full task rows never enter chat messages.
9. Cancelling through the actual Assistant chat endpoint immediately removes all linked normalized draft rows and prevents subsequent confirmation.
10. No uncaught browser runtime errors.

The forced database-validation failure intentionally appears as an error in the isolated server log; the test asserts full rollback. Existing Mongoose deprecation warnings are unrelated to import correctness.

## Review and fixes
Independent read-only review found two Important issues and no Critical or Minor issues. Both were reproduced and fixed:
- XML whitespace/quote/entity variants bypassing regex bounds: replaced with SAX validation of actual coordinates, metadata ranges and workbook named ranges before ExcelJS allocation.
- Assistant chat cancellation retaining draft rows: cleanup now participates in the command transaction.

Browser testing additionally exposed and fixed the internal localhost vs browser Host origin comparison, Mongoose's default empty Assistant reference, and file input reset after cancellation. Regression tests cover each.

## Practical limits
The live OpenAI provider was not invoked. Browser testing starts from a controlled reviewed Assistant browser command, and then uses the real UI, authentication, endpoints and database transaction. Existing mocked-provider Assistant regression tests pass. Production hosting and production data were not used.

The feature preserves existing per-task sprint capacity semantics and imports top-level tasks only, with a maximum of 200 task rows and a 2 MiB file (16 MiB actual archive expansion). No task updates, subtask hierarchy or dependency import are included.

Dependency installation reported npm audit advisories (8 total, compared with 6 in the original checkout). The added ExcelJS/uuid chain advisory concerns caller-provided buffers in UUID v3/v5/v6; ExcelJS uses UUID v4, not that affected API. Existing framework/build-tool advisories remain outside this change; no broad dependency upgrades were performed.
