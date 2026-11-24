# Assistant Input Repair Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Follow TDD for each behavior change.

**Goal:** Prevent bot-generated field names and serialized calendar dates from blocking Admin actions in chat.

**Architecture:** Normalize inputs against the registered operation contract before hydration, validation, persistence and read-only execution. Return unknown-field contract errors to the model for bounded repair within the same turn, while preserving real missing-value questions and explicit confirmation.

**Tech Stack:** TypeScript, Zod 4, Vitest, Next.js.

**Spec:** The user's reported sprint/project validation failures and request to check every registered Admin action; existing `docs/superpowers/specs/2026-11-24-admin-assistant-design.md` supplies application context.

## Global Constraints

- Reuse original actions and strict validation; never invent IDs, dates, reasons or consent.
- Preserve secure controls, snapshot checks and exact revision confirmation.
- Do not call production data or live model services in tests.

## Review Focus

- Existing broken drafts recover without losing prior answers.
- Calendar dates normalize recursively; instants, time-of-day, false, zero and empty arrays survive unchanged.
- Invalid/ambiguous dates and conflicting aliases remain explicit errors.
- Unknown nested fields never become user-facing requests to debug JSON contracts.
- All registered contracts retain strictness, secure handling and no-write-before-confirm behavior.

### Task 1: Normalize operation inputs

**Files:** `src/server/assistant/operation-input.ts` (new), `commands.ts`, shared date schemas, `commands.test.ts`, registry tests.

- [x] Write and run failing tests for the reported sprint payload, project dates, nested inputs, query dates, conflicting aliases and old drafts.
- [x] Implement schema-directed calendar normalization and narrow documented aliases before hydration/storage/query execution.
- [x] Run focused tests and verify original actions receive canonical fields only after confirmation.

### Task 2: Repair model contract mistakes inside the turn

**Files:** `operation-input.ts`, `tools.ts`, `agent.ts`, agent and conversation integration tests.

- [x] Write and run failing tests for unknown-field repair and bounded retry.
- [x] Feed exact safe contract feedback back to the model; keep actual missing-value questions in chat.
- [x] Verify unsupported/credential/security errors remain rejected and no malformed draft can execute.

### Task 3: Verify registry and integration

- [x] Run coverage across all registered operation contracts and real route/adapters.
- [x] Run the full test suite, lint, production build and post-build typecheck.
- [x] Review the diff and record verified results before integration.

## Execution record

- Ruling: Continue in the existing `dev` workspace and approved dev-to-main release workflow; this is a correction to the same chat-action implementation already being validated by the user.
- RED: The reported payload, project/nested/query dates, old draft recovery and conflicting aliases failed before the boundary fix. The first focused command suite then passed 34 tests.
- RED: Same-turn repair and retry bounds initially returned HTTP 502; after structured contract feedback the route integration tests passed.
- Review: Reproduced and fixed legacy nested keys that recursive merging cannot remove. Explicit `replaceDraft:true` rebuilds all known canonical inputs; failed replacement preserves the previous draft and successful replacement increments its revision. Prior proposal impact provenance remains available to reset changed scope consent.
- Review: Missing/invalid discriminated union selectors now return contract feedback. Exact literal alternatives remain valid, including the optional empty dependency date.
- Final verification: 123 test files / 1,089 tests passed; lint, production build, post-build typecheck and `git diff --check` passed. Registry coverage includes all 72 operations. Fresh independent review found no remaining Critical or Important issues after regression fixes. Automated tests use controlled transports; no production mutations or live model calls were performed.
