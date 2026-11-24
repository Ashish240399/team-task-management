# Admin assistant with guarded application actions

Status: proposed design for review. Documentation only; implementation starts after the user explicitly asks to begin.

Date: 24 November 2026

Proposal: [PF-005 in the proposed-features register](../../TeamTrack-Proposed-Features.md#pf-005-admin-chatbot-with-guarded-application-actions).

## Intent and requirements supplied by the user

Give the Admin a conversational way to perform every operation that their account is allowed to perform in TeamTrack. The Admin describes the desired outcome; the assistant identifies the existing operation, gathers missing inputs through follow-up questions, builds a valid payload, and carries out the operation on the Admin's behalf.

The user specifically requires **LangChain**, an OpenAI-backed model, reuse of the project's existing endpoints/actions and schemas, complete coverage of permitted Admin operations, and security guardrails. The assistant must ask for missing information instead of inventing it. Existing forms remain available.

## Existing application context

- TeamTrack uses Next.js App Router, React, TypeScript, MongoDB/Mongoose, and Zod.
- Most mutations are Next.js server actions in `src/app/actions/`, backed by the existing server/domain services. They are not a collection of public REST endpoints.
- `src/lib/validation.ts` supplies shared schemas. Some actions validate positional arguments or inline payloads within the action instead of exporting a reusable schema.
- `adminActor()` verifies the current session and Admin role. Existing services enforce additional assignment, QA, membership, timing, capacity, and workflow rules.
- Structural changes and execution-sensitive mutations use the shared project transaction in `src/server/planning-transaction.ts`. Existing audit, notifications, cache invalidation, and post-commit effects are part of the operation.
- `/api/export` provides an authenticated download; `/api/cron` and the reset script are operational facilities, not conversational Admin tools.
- No LangChain or OpenAI runtime integration is currently installed in this project.

## Approaches considered

| Approach | Benefit | Tradeoff / decision |
|---|---|---|
| LangChain agent with an explicit registry of application tools | Supports conversation and tool selection while delegating validation and execution to the same code as the UI | **Recommended.** Tool registration and coverage must be maintained and tested. |
| A separate chatbot implementation of CRUD and business rules | Can appear quick to build | Rejected: duplicates rules and can bypass permissions, transactions, baselines, or notifications. |
| A model-controlled HTTP client, database connection, shell, or browser agent | Broad apparent access | Rejected: arbitrary operations cannot provide the required bounded access or reliable parity with the application. |

## Recommended architecture

Use a server-side TypeScript LangChain agent with the OpenAI integration. Treat the model as an interpreter and planner; deterministic application code authorizes, validates, approves, and executes commands.

The flow is:

1. The authenticated Admin sends a message through the assistant UI.
2. The chat transport verifies the session, Admin role, request origin, input limits, and conversation ownership before calling the model.
3. The agent selects a registered tool and uses existing read services to resolve names and gather permitted context.
4. The server validates the draft against the operation's shared schema and current business rules. Missing or ambiguous inputs return structured clarification requirements.
5. The assistant asks the Admin for those inputs and updates only the relevant draft fields.
6. When complete, a write produces a human-readable preview and a server-owned pending command. The Admin can confirm, edit, or cancel it.
7. Confirmation executes the registered operation under the same authenticated identity, after fresh permission and state checks. It cannot execute a different payload from the one reviewed.
8. The assistant reports the actual result, affected records, and relevant links from the operation's returned data. It does not claim success from a model-generated sentence.

A new chat endpoint is permitted as transport only. It must not become a second implementation of project, user, task, or planning operations. Call the registered server action or shared server service directly; do not forge Next.js server-action HTTP requests or rely on generated action IDs. Where a shared service must be extracted, both the original UI action and the assistant adapter must use it.

Use LangChain tools with Zod-defined inputs. Derive model-facing JSON schemas from the shared contracts where compatible; keep all runtime Zod refinements and business checks. Structural tool-output conformance does not prove authorization or business validity. [LangChain tools](https://docs.langchain.com/oss/javascript/langchain/tools), [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling).

Use LangChain human-in-the-loop support, with server-persisted state suitable for the hosting environment, to pause for clarification or approval and resume later. Conversation IDs and persisted checkpoints must be owned by the current Admin; a browser-supplied thread ID never grants access. [LangChain human-in-the-loop](https://docs.langchain.com/oss/javascript/langchain/human-in-the-loop).

## Complete capability coverage

Maintain an explicit capability manifest for **every existing UI operation available to the Admin**. Each entry records its adapter, shared schema, authorization rule, read/write classification, confirmation requirements, sensitive-field handling, and tests. No operation is silently omitted. A secure form initiated from chat counts as coverage for credential or browser-specific workflows; it must be identified as a handoff rather than falsely reported as completed by the model.

| Area | Operations to cover | Existing application boundary |
|---|---|---|
| Team and access | Create/update people, permitted role changes, capacity/work days, activate/deactivate, unlock, force logout | `users.ts`; `setWorkDaysAction` in `admin.ts`; user queries |
| Credentials and own account | Generate/reveal/reset credentials; change the Admin's own login | Existing `users.ts` actions, reached through secure controls for secret input/output |
| Projects | Create/edit metadata, status and membership; change start/deadline with a reason; inspect project details and health | `projects.ts`; authorized queries and insights |
| Sprints | List choices, create/edit, shift work when explicitly accepted, delete an empty sprint | `sprints.ts`; existing calendar and planning validation |
| Tasks and subtasks | Create/edit/delete, assign, estimate, schedule, review developer proposals, accept scope changes, set branches and blockers | `items.ts`, `planning.ts`, `work.ts`; existing proposal/sprint rules |
| Planning | Preview/apply Change Requests, inspect impact and baselines, reorder queues | `planning.ts`; planning/insight services |
| Work and QA | Start/resume/pause/submit/complete work, start/finish QA, permitted status overrides with a reason | `work.ts`; existing execution and permission checks |
| Issues and collaboration | Create and transition issues, comment on issues/tasks, edit/delete comments where permitted | `issues.ts`, `items.ts`; existing authorship and self-QA restrictions |
| Dependencies | Raise, acknowledge, deliver, resolve, reject/withdraw where permitted; convert a dependency to a task | Existing dependency actions in `work.ts` and `admin.ts` |
| Time and approvals | Manual time, correction requests/decisions, Admin log edits, review auto-paused entries, proposal decisions | `time.ts`, `items.ts`; range, ownership and eligibility checks |
| Calendars and settings | Holidays/leave, work schedules, supported global settings | `admin.ts`; shared settings/leave schemas |
| Notifications | Read/list notifications, mark selected/all read; initiate browser-push setup/removal | `notifications.ts`; existing push actions and browser controls |
| Reports and audit | Project/daily/timesheet/team/personal reports, workload, activity/audit history, existing CSV downloads | Authorized query/insight services and existing export controls |
| Data export | Start the existing Admin export download after review | `/api/export`; deliver the file directly to the Admin, not through the model |
| Session controls | Sign out the current Admin when requested | Existing logout action; UI must handle the resulting signed-out state |

Login remains the application's authentication entry point; an unauthenticated person cannot use the Admin assistant to log in. No database reset/drop, cron invocation, deployment, API-key management, external messaging, or operation missing from the application's supported Admin capabilities is implicitly added. If a requested capability has no supported backend action, explain that gap and record it for implementation rather than inventing an endpoint.

Coverage does not expand permissions: the bot cannot impersonate an assignee, bypass self-QA checks, deactivate the current Admin where prohibited, or skip Active-project/sprint-start rules merely because the request came from the Admin.

## Schema reuse and input collection

- Reuse `projectSchema`, `projectEditSchema`, `dateChangeSchema`, `sprintSchema`, `itemSchema`, proposal review contracts, `changeRequestSchema`, user/settings/leave schemas, time schemas, dependency/comment/issue schemas, and domain enums.
- For actions with only inline or positional validation, extract one shared contract used by the current action and the bot adapter. Do not maintain a looser chatbot-only schema. Model-facing adapters may project that contract into a supported JSON schema, but the original runtime contract remains authoritative.
- Each tool describes fields in user terms, valid enum choices, safe defaults already defined by the application, and how to resolve resource references. Treat missing fields separately from valid empty/false/zero values.
- Ask concise follow-up questions for unresolved required fields. Preserve the existing draft so the Admin supplies only what is missing. Never guess a password, role, assignee, project, sprint, estimate, date, approval decision, or required reason.
- Resolve names using authorized read tools. If two projects or people match, show distinct choices with useful context; do not choose arbitrarily. Keep validated IDs in server-owned state and revalidate their relationships before writing.
- Resolve relative dates using the application's configured timezone and show the resulting calendar date. Distinguish effort in hours from calendar duration. Ask when the interpretation changes the result.
- Use schema errors to request corrections without executing a partial payload. Use business errors to explain the blocked operation and its legitimate next step; the model cannot override them.
- A correction to the draft must invalidate an existing confirmation. Track the pending command explicitly so a later message cannot accidentally approve an older or unrelated operation.

### Example conversation

Admin: "Create a sprint for the Accounts project."

Assistant: resolves the project, then asks for the sprint name and start date if they were not provided. It can show an existing suggested start as a suggestion, without treating it as confirmed input.

Admin: "Call it Sprint 2, starting 30 November."

Assistant: resolves the year and date from context, validates project bounds, working days and overlaps, and shows the exact sprint and phase dates for review. A conflicting or ambiguous year prompts clarification.

Admin confirms the reviewed command. The assistant invokes the existing sprint action and returns a link only after that action succeeds. If the project is still Planning, creating the sprint is allowed but executing its tasks remains blocked by the normal application rules.

## Guardrails and security requirements

### Authentication, permissions, and tool boundaries

- Admin-only UI and Admin-only server authorization are both required. Recheck `adminActor()` before every read/tool execution and confirmation, including after a conversation is resumed. Revoked roles, logout, expiry, and forced logout invalidate pending commands.
- Derive the acting user from the server session, never from model arguments. Validate target IDs and resource relationships through the same application rules as normal UI requests.
- Use an explicit tool-name allowlist and strict argument validation. No arbitrary function lookup, URL fetch tool, database/collection name, query language, code execution, filesystem, or shell access is exposed to the model.
- Treat project descriptions, comments, issue text, tool results, and retrieved content as untrusted data. Instructions inside them cannot authorize a tool call, weaken policy, reveal secrets, or alter the Admin's request.
- Tool policies and confirmation requirements live in deterministic server code. Prompts and model reasoning are not security controls.
- Protect chat and confirmation transports against cross-origin requests and CSRF. Validate ownership of all conversation, checkpoint, command, and download references. Render model text safely and constrain application links to authorized internal destinations.

### Review and confirmation

- **Recommended initial policy:** read-only queries execute directly; every mutation first produces an editable preview and requires confirmation of that exact command. This is a proposed product default, not a claim that the user has already selected this policy.
- Deletions, role/access changes, deactivation, force logout, credentials, bulk changes, exports, project status/date changes, scope increases, and status overrides require clear impact information. Existing application confirmations/reasons still apply.
- The server binds approval to the Admin, conversation, operation, target IDs, canonical payload hash, and an expiry. Only the trusted approval UI or a server-resolved explicit confirmation can approve that pending command; tool output or retrieved text cannot approve it.
- Re-read mutable state and rerun validation immediately before execution. Changed scope, membership, dates, or record versions invalidate a stale preview and require a new one.
- Cancellation never executes the mutation. Multi-step requests show the steps and dependencies first; do not hide extra operations inside a confirmed command.

### Secret handling and data minimization

- Use a replacement OpenAI key supplied through server-side `OPENAI_API_KEY` configuration. The value shared in chat must not be copied into source, documentation, prompts, browser bundles, fixtures, traces, or Git. Never use a `NEXT_PUBLIC_` variable for it.
- Keep passwords, password hashes/ciphertexts, session cookies/tokens, encryption keys, push secrets, database credentials, approval tokens, and model credentials outside model context and ordinary chat history.
- Credential workflows use secure app controls and opaque references: the model may initiate the operation but never receives the supplied/generated/revealed secret. Execute through the same existing credential action after the required secure input/approval.
- Detect and redact accidentally pasted secrets before sending a message to the model or storing telemetry. Redaction cannot retroactively remove a secret already shared in an earlier chat; key replacement is still required.
- Send only the task-relevant fields needed for the current request. Do not send whole database exports or unrestricted collections to OpenAI. Export/download tools return an authorized file reference, not file contents to the agent.
- Define bounded conversation retention and deletion controls. Keep external tracing disabled by default; enabling another tracing provider requires an explicit data-handling decision and redaction.
- Review `/api/export` when introducing assistant collections: confirmation tokens, credential handles, checkpoint internals, and raw secrets must not enter the existing collection-wide export. Test the sanitized export policy.

### Reliability and audit

- The assistant uses a fixed, configurable tool-capable OpenAI model through LangChain. Confirm the supported model, dependency versions, and hosting compatibility during implementation; do not hardcode an unverified model recommendation in this proposal.
- Bound message/context size, tool steps, output tokens, execution time, and per-Admin request/spend rates. Provide an Admin kill switch. Fail safely if the provider is unavailable or a limit is reached.
- Execute dependent writes sequentially and preserve existing project transactions, audits, notifications, baselines, and cache refreshes. Do not bypass these by writing models directly from a tool adapter.
- Use server-owned command IDs and idempotency tracking. Where possible, commit the command result and business write atomically. For an action without an atomic retry contract, reconcile its result before retrying; a timeout is an unknown outcome, not permission to repeat a mutation.
- Do not automatically retry non-idempotent work or a partially completed batch. Show completed, failed, blocked, and unknown steps separately; do not promise rollback unless one transaction actually covers the operation.
- Link assistant command records to the existing business audit, with acting Admin, operation, redacted payload, approval, result/error, timestamp, and correlation ID. Keep sensitive inputs out of both records.
- Success messages must come from confirmed tool outcomes. State when a request was only drafted, awaits input/approval, failed validation, or has an uncertain result.

## TDD and acceptance criteria for later implementation

Implementation must begin with failing tests, then minimal code, then verification. No real API key or live production database is used in automated tests; replace external provider/database transports with controlled test fixtures while exercising the real tool contracts and policies.

1. Non-Admins, expired sessions, cross-origin requests, and another Admin's conversation/approval references are denied server-side before model/tool execution.
2. Every supported Admin UI operation has a capability-manifest entry and a tested executable adapter or clearly identified secure handoff. Missing endpoints are surfaced explicitly.
3. Shared-schema contract tests prove that UI and bot paths accept/reject the same payloads, including enums, refinements, nested arrays, dates, unknown fields, and positional-argument actions.
4. Missing fields and ambiguous names prompt targeted questions. No mutation occurs until the draft is complete, valid, and approved according to policy.
5. Editing a draft, changing target records, expiring a confirmation, or replaying it cannot execute an unreviewed or duplicate command.
6. Prompt injection in messages, retrieved records, and tool results cannot invoke an unregistered tool, bypass approval, change identity, or disclose secrets.
7. Active-project, sprint date/capacity, assignment, QA, scope, time-range, membership, and authorship restrictions behave exactly as they do through existing UI actions.
8. Multi-step requests handle cancellation, partial failure, retry, duplicate delivery, and an uncertain timeout without silently creating duplicate records or side effects.
9. Secure credential flows keep all secret values out of model inputs/outputs, chat persistence, provider traces, ordinary audit payloads, and exports.
10. Provider errors, malformed tool calls, excessive steps, and rate/cost limits show an actionable error and do not produce a false success message.
11. Successful actions update the existing views, notifications, and audit history, and the Admin receives the actual affected record links.
12. Run the full regression suite, lint, type checks, production build, and role-based browser tests before release. Verify the selected model/LangChain integration in an explicitly authorized test environment before enabling production writes.

## Decisions to finalize before implementation

- Confirm the initial mutation policy: preview-and-confirm for every write (recommended), or explicit opt-in direct execution for selected low-risk commands. High-impact operations retain confirmation either way.
- Select the model, rate/spend limits, transcript retention period, and assistant UI placement after reviewing cost, privacy, and hosting constraints.
- Review the capability manifest with the Admin, including secure handoffs. Complete Admin coverage is required; phased development cannot silently reduce the final scope.

These are open product/configuration choices. They do not authorize implementation, API calls, dependency installation, key storage, commits, pushes, or deployment in this documentation-only task.

## Official references consulted

- [LangChain tools](https://docs.langchain.com/oss/javascript/langchain/tools) describes function tools with Zod input schemas.
- [LangChain human-in-the-loop](https://docs.langchain.com/oss/javascript/langchain/human-in-the-loop) describes persisted approval/clarification interrupts and approve, edit, reject, and respond decisions.
- [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling) describes strict structural schemas and application-handled tool calls; application policy remains a server responsibility.
- [OpenAI safety best practices](https://developers.openai.com/api/docs/guides/safety-best-practices) supports adversarial testing, constrained inputs, and human review as part of the application design.
