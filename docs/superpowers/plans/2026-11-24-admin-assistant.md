# Admin Assistant Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans and test-driven-development. The user requested immediate implementation and delegated remaining design choices; no additional design approval is needed.

**Goal:** Ship the first working Admin Assistant in the existing admin UI, with LangChain/OpenAI chat, real authorized reads, and explicit handoffs to existing application controls.

**Architecture:** A dedicated `/assistant` page talks to an Admin-only, same-origin transport. A bounded LangChain tool loop exposes only typed, authorized read tools and a fixed operation handoff catalog. MongoDB owns conversations, concurrency leases, retention and per-Admin request limits. Model text is rendered as text; navigation cards come only from deterministic tools.

**Tech Stack:** Existing Next.js, React, TypeScript, Zod, Mongoose, Vitest/Testing Library; `@langchain/core` and `@langchain/openai`.

**Spec:** `docs/superpowers/specs/2026-11-24-admin-assistant-design.md`.

## Global constraints and decisions

- Work in the supplied `dev` checkout, preserve pre-existing documentation edits, and leave changes reviewable without committing or deploying.
- This is milestone 1 of the larger design. Direct conversational writes and persisted approval/checkpoint execution are deferred explicitly, not removed from final scope. All writes use named secure form handoffs in this milestone.
- Every eventual write must use preview-and-confirm. Never expose arbitrary actions, HTTP/DB/shell tools, secret values, or model-created URLs.
- Assistant is disabled unless `ADMIN_ASSISTANT_ENABLED=true`, `OPENAI_API_KEY` and `OPENAI_MODEL` are configured. Select the model in server configuration; do not assume account access. No live provider or production DB calls during tests.
- Use 7-day transcript retention, 20 turns per conversation, at most 4 model rounds / 6 tool calls per request, 60-second request deadline, 4,000-character messages, bounded tool outputs, and 10 requests per Admin per minute. Disable external tracing.
- Pasted credential-like values are redacted before persistence/provider use. Assistant collections are excluded from backup exports.

## Review focus

- Session/role revocation during tool execution must fail authorization, not reuse the initial actor.
- A supplied conversation ID must never read, alter, or delete another Admin's chat.
- A model-proposed URL or tool name must never become executable navigation or code.
- A double submit must not race conversation history; a failed call must release its lease.
- Provider failures and limits must produce useful errors without leaking provider responses or secrets.

### Task 1: Contracts, policies and operation catalog

- [x] Write failing tests for message validation/redaction, safe operation handoffs, required target IDs, configuration and explicit coverage of existing Admin action boundaries.
- [x] Run focused tests and verify the missing behavior fails.
- [x] Implement shared DTOs, input contracts, redaction and complete fixed handoff manifest.
- [x] Run focused tests, record result below.

### Task 2: Authorized tools and bounded LangChain runner

- [x] Test real tool wrappers with controlled query transports; cover projection, truncation, invalid/unknown tools, fresh Admin checks, strict arguments and provider failure.
- [x] Implement project search, team search, project inspection and secure operation handoff tools; use only existing read services.
- [x] Add configurable OpenAI integration with retries/tracing disabled and deterministic limits.
- [x] Verify tool-loop tests without provider/database access.

### Task 3: Conversation storage and guarded transport

- [x] Write failing tests for denied roles/origins, malformed/oversized requests, ownership, rate limits, leases, retention, deletion and sanitized exports.
- [x] Implement owner/session-scoped Mongo conversations and atomic rate/lease boundaries; authenticated GET/POST/DELETE transport.
- [x] Exclude assistant collections from `/api/export` and test the actual export route.
- [x] Run transport/store/export tests.

### Task 4: Admin UI and integration

- [x] Write failing UI tests for admin-only navigation, setup state, starter prompts, conversation restore/send, retryable errors, trusted handoff cards and clearing history.
- [x] Build responsive `/assistant` page using existing components and styles; accessible composer, pending state, plain-text messages, server-generated action cards and clear milestone messaging.
- [x] Document configuration and milestone scope in `.env.example` and README.
- [x] Run focused tests, full suite, lint, typecheck and production build. Inspect a local browser if available without real provider/database credentials.

## Execution record

- User explicitly delegated outstanding design decisions and requested implementation with Superpowers and TDD.
- Pre-existing changes: `docs/TeamTrack-Proposed-Features.md` modified; source design is untracked. Preserve both.
- Baseline: `npm.cmd test` passed: 98 files, 573 tests. PowerShell requires `.cmd`, because `.ps1` execution is disabled.
- Native execution in the supplied workspace; no worktree created because none was requested and current edits/design must remain available in the IDE.
- Tasks 1–4 implemented with tests first. New behavior covers contracts, credential redaction, capability coverage, tool projection/limits, fresh authorization, ownership/leases/rate limits, transport guards, export exclusion, setup state, chat interactions and error recovery.
- Independent read-only review identified two important integration issues. Fixed both with failing-to-passing regressions: preserve original LangChain AIMessage/Responses reasoning state for tool continuations, and point time operations to the item's Time tab. The real LangChain adapter is exercised with fixture fetch only, without provider requests.
- Related destination verification corrected work schedules/personal leave to resolved user profiles; shared holidays remain in Settings. Missing targets produce clarification data, and stale teammate IDs are rejected.
- Review also identified history deletion while chat is disabled and expired-conversation recovery. Both were fixed with UI regressions because disabling a provider must not disable transcript deletion, and an unavailable conversation must not trap the Admin in a broken thread. No review findings remain deferred.
- Final full suite: 109 files, 624 tests passed (51 additional tests). Lint, standalone typecheck and production build passed. An initial standalone typecheck raced the build's regeneration of `.next/types`; the sequential rerun after the successful build passed.
- The existing Vite tsconfig-paths deprecation warning remains; no unrelated test-runner configuration changes were made.
- Browser visual QA remains unverified. An isolated fixture preview was attempted, but Computer Use stopped because it could not determine the current browser URL with enough confidence. Browser automation stopped immediately; temporary preview files/server were removed. Real provider/model availability and MongoDB integration require later test-environment validation.
- Changes remain local on `dev`, without commit, push, deployment or live OpenAI/production database requests. The assistant remains disabled by default. Direct chat writes, approval checkpoints and write-schema parity remain explicit subsequent milestones under the original design.

