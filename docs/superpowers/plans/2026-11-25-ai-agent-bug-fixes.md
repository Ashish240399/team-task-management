# Admin assistant QA fixes implementation plan

> Execute with Superpowers systematic debugging, TDD, and independent file ownership.

**Goal:** Address AI-01 through AI-28 from the AI agent bug sheet and open a PR targeting dev.
**Spec:** docs/qa/TeamTrack-AI-Agent-Bug-Sheet.md
**Architecture:** Preserve server-owned reviewed commands and existing application actions. Recover model input mistakes as bounded tool feedback; validate drafts against current domain records; keep credentials confined to secure controls. Do not add dependencies or change production data.
**Tech stack:** Next.js, React, TypeScript, Zod, Mongoose, Vitest, Testing Library.

## Global constraints
- Base: origin/dev at cb444f7. Branch: codex/TASK-027-qa-bug-sheet-fixes. Original checkout is untouched.
- Every behavior fix needs a regression that fails first, followed by a passing focused run.
- No generated credentials, passwords, provider secrets, or backup contents in model messages or persisted chat.
- Fixed means code plus automated evidence; live model/browser verification remains separate.

## Review focus
- Rejected corrections must disable the old approval without destroying useful fields.
- Membership additions/removals must preserve unrelated members and show the resulting change.
- Compound requests must remain visible without preparing multiple executable drafts at once.
- Unknown tools and bad input recover without bypassing authentication or confirmation.
- Hydration and browser-only actions must remain deterministic and keep credentials local.

### Task 1: Safe command contracts and draft corrections
Files: src/server/assistant/commands.ts, operation-input.ts, operations-access.ts, operations.ts and their tests.
- [x] Reproduce AI-02/03/04/11 with real command-service and adapter tests (invalid values, additive membership, empty actions, rejected corrections).
- [x] Apply minimal safe contract/service fixes; verify focused tests pass.
- [x] Report exact RED/GREEN evidence and any integration requirements.

### Task 2: Domain-aware action previews
Files: src/server/assistant/operation-context.ts, operations-projects.ts, operations-work.ts and their tests; sprint validation only if needed for AI-23.
- [x] Reproduce AI-10/13/14/23 preview failures with mocked DB boundaries and real context logic.
- [x] Validate duplicate codes, membership, dates; explain empty sprint choices and calendar defaults; return actionable overlap feedback.
- [x] Verify focused tests pass, report evidence.

### Task 3: Secure and readable chat UI
Files: src/components/assistant/* and tests; deterministic shell hydration if root cause is established.
- [x] Reproduce AI-05/16/22/25/26 through user-visible component behavior.
- [x] Add secure password generation, readable nonempty fields, full-name greeting and proven hydration fix.
- [x] Verify focused tests pass, report evidence.

### Task 4: Agent recovery, routing and conversation behavior
Files: src/server/assistant/agent.ts, tools.ts, store.ts, src/app/api/admin-assistant/route.ts and their tests.
- [x] Reproduce AI-01/05/06/07/08/09/12/15/17/18/19/20/21/24/27/28 at model/tool/route boundaries.
- [x] Supply authenticated identity, bounded recoverable tool errors, immediate read queries, faithful-input instructions, compound-request continuation and friendly explicit decisions; acquire leases before counting rate use.
- [x] Verify focused tests pass. Model linguistic quality must be reported as needing live re-test, not proven by prompt string checks.

### Task 5: Integration, evidence and PR
- [x] Review all fixes against every sheet entry and cross-module contracts.
- [x] Run full npm test, npm run lint, npm run build, npm run typecheck and git diff --check.
- [x] Request independent whole-branch review and address material findings with RED/GREEN tests.
- [x] Update bug sheet with truthful per-ID status/evidence/limits.
- [x] Commit, push task branch and create PR to dev. Do not merge.


## Execution evidence / decisions

- Baseline: 1,200 passing tests across 123 files. All behavioral fixes used observed RED then GREEN regression runs.
- Independent file ownership: command service/contracts; domain previews/sprint validation; secure UI/hydration; coordinator-owned agent/tools/routes/persistence.
- Initial code review surfaced numeric sign/decimal coercion, invalidation gaps and queued-action lifecycle defects. These were reproduced and fixed. Parent sprint moves now preview consent and shifted child schedules while metadata-only edits retain the existing rollup behavior.
- Schema construction omits the old defaulted membership field before redefining it as optional for delta input; this retains type safety and requires canonical reviewed membership at execution.
- Status ruling: AI-04, AI-16, AI-17 and AI-24 remain Partly fixed because production model behavior or the exact reported upstream error could not be verified locally. Do not claim all 28 issues are live-verified.
- No new dependencies, production data changes or database migrations. Preserve the worktree after PR creation for review feedback.

## Final verification

- `npm test`: 1,288 tests passed across 124 files (baseline: 1,200 across 123).
- `npm run lint`: passed.
- `npm run build`: passed.
- `npm run typecheck`: passed separately after the build.
- `git diff --check`: passed.
- Remote dev re-fetched before publication: still cb444f7, no base changes.
- Independent review: all material findings addressed with observed failing regressions and passing focused/final runs; no deferred minor findings.

## Pull request

[PR #1 — agent chat and action preview fixes](https://github.com/Ashish240399/team-task-management/pull/1) targets `dev`. The worktree is retained for feedback.

The first Vercel check could not associate the automatically configured local Git author with a GitHub account. The follow-up documentation commit uses the authenticated owner's GitHub noreply identity for author/committer attribution; application code and the verified test tree are unchanged.
