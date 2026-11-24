# TeamTrack: Additional Proposed Features

| | |
|---|---|
| **Created** | 24 November 2026 |
| **Purpose** | Collect additional feature proposals for review before implementation. |
| **Status** | Implementation status is tracked per proposal below. |
| **Related documents** | [Product requirements](TeamTrack-PRD.md) · [Sprint planning design](superpowers/specs/2026-11-24-project-sprints-design.md) |

Keep the existing PRD as the reference for established requirements. Add new ideas here with a stable proposal ID, the problem, proposed behavior, and any decisions still needed. Update each proposal's status as it is reviewed and implemented.

## Proposal register

| ID | Proposal | Status | Added |
|---|---|---|---|
| PF-001 | Developer estimates and dates for proposed subtasks, with admin review and explicit scope approval | Implemented; automated tests verified | 24 November 2026 |
| PF-002 | Fix notification unread badge remaining after notifications are viewed | Implemented; automated tests verified | 24 November 2026 |
| PF-003 | Enforce project and sprint start conditions before task execution | Implemented; automated tests verified | 24 November 2026 |
| PF-004 | Preserve accumulated task timer time across breaks and resumes | Fixed; regression tests verified | 24 November 2026 |
| PF-005 | Admin chatbot with guarded application actions using LangChain and OpenAI | Proposed; documentation only, awaiting approval to start | 24 November 2026 |

## PF-001: Subtask proposals with estimates and development dates

### Problem

A developer can discover work that needs more effort than the parent task originally allowed. The admin needs to understand that impact before approving it, while the developer needs a way to communicate a realistic estimate and timeline.

Before this change, developers proposed a subtask's title and description. The admin supplies estimated hours and development dates during approval. Approved subtasks roll up into their parent task, so approval can increase the parent's estimate beyond its original value without a separate, explicit scope-increase decision.

### Proposed behavior

1. **Developer proposes the work.** Under their assigned task, the developer enters the subtask title, description, estimated hours, proposed development start and finish dates, and a reason for the request. The subtask inherits the task's sprint.
2. **Proposal stays pending.** It does not change committed hours, dates, capacity allocations, or project totals, and cannot be worked on through the timer until approved.
3. **Admin reviews the impact.** Show the developer's requested hours and dates alongside the original task plan, existing approved subtasks, and the resulting task total and date range. Clearly show any increase in hours or extension of dates, plus relevant capacity and sprint warnings.
4. **Admin decides.** Provide **Approve**, **Edit and approve**, and **Reject with a reason**. Editing allows the admin to adjust the estimate and development dates before approving. Keep the developer's original request available for comparison.
5. **Scope increases require an explicit decision.** Allow an over-budget proposal to be submitted. If approval would increase the task's committed hours or extend its approved dates, require explicit approval of that impact and a recorded reason. Do not silently expand the plan.
6. **Apply the approved plan.** Recheck sprint dates and developer capacity on the server, apply the final approved values, recalculate the parent and project, and notify the developer of the outcome and any adjustments.
7. **Preserve history.** Retain the original approved estimate and dates for comparison with the revised plan. Record who proposed, edited, approved, or rejected the request and when.

### Estimate and date rules

- Check the **combined approved subtask total**, including the proposal being reviewed, rather than comparing each subtask separately with the parent estimate.
- When splitting a task for the first time, account for the existing automatic **Remaining work** subtask. Show the actual resulting total without counting both the parent and its children as separate effort.
- Distinguish estimated effort in hours from the calendar span between development dates.
- Approved dates must fit the sprint's development window and pass capacity validation. Approving a proposal must not silently move sprint dates or consume its reserved QA and deployment days.
- Preserve the original baseline when approving a revised plan so estimate-versus-actual comparisons remain meaningful.

### Example

The task originally allows **8 hours**. Its approved subtasks already total **6 hours**, and the developer proposes another **6 hours**. The review shows **8 hours originally approved → 12 hours proposed total → 4-hour increase**.

The admin can approve the increase explicitly, adjust the proposal before approving, or reject it with an explanation. The developer's pending request alone does not increase the task budget.

### Implementation decisions

- Proposal approval itself records the explicit scope decision, reason, original request, and resulting impact. Active projects receive a new baseline; previous versions remain intact. A separate Change Request is not required for the same approval.
- The admin can edit title, description, hours, and dates before approving. Rejection retains the full request and authorship in the audit history.
- Review includes approved sibling details and advisory capacity warnings across the assignee's existing planned work. Final individual capacity and sprint bounds are enforced on approval.

### Acceptance criteria

- A developer can submit estimated hours and development dates with a subtask proposal, including a request that exceeds the original task estimate.
- Pending proposals do not affect the committed plan or enable timers.
- The admin can review the requested values, edit hours and dates, and approve or reject the request.
- The impact preview correctly includes approved siblings and any Remaining work subtask, without double counting the parent.
- An increase in committed task hours or an extension of approved dates cannot be applied without explicit scope approval.
- Approval validates the final dates and capacity; failed validation leaves the proposal pending and the committed plan unchanged.
- The original request, original task baseline, final approved values, decision history, and developer notification remain available.

## PF-002: Notification unread badge remains after viewing

### Reported problem

After the user views a notification, the notification badge still shows **1**. The expected behavior is for the unread count to decrease when that notification is read and for the badge to disappear when no unread notifications remain.

**Evidence status:** The reported behavior and read-failure/stale-count cases are covered by automated regression tests. Device-level browser QA has not been performed for this change.

### Behavior before implementation

The notification list currently marks a notification as read when its row is clicked, or marks all notifications as read through **Mark all as read**. Merely opening the notification list does not automatically mark its displayed notifications as read. A read action already exists; investigation should distinguish that interaction rule from a badge that fails to refresh after a successful read.

### Proposed fix

- Treat notifications displayed on the Notifications page as read once they have been shown to the user. Mark only the displayed notifications; preserve unread status for notifications that have not been shown or arrive afterward.
- Opening an individual notification must also mark it as read, including when it navigates to a task or another page.
- Update the notification row's unread styling and the global badge promptly after a successful read, without requiring a manual page refresh.
- Hide the numeric badge at zero. Keep **Mark all as read** available as an explicit bulk action.
- Persist the read state so navigation, reloads, and later sessions show the correct count.
- If saving the read state fails, show an error and keep or restore an accurate unread indicator rather than silently pretending the operation succeeded.
- Limit all read-state changes to the signed-in user's notifications.

### Acceptance criteria

- With one unread notification, viewing it changes the unread count from **1 to 0** and removes the badge.
- With several unread notifications, reading one decreases the count by exactly one; repeating the action does not decrease it again.
- Opening the Notifications page clears unread status for the displayed notifications without clearing unseen or newly arriving notifications.
- Following a notification's link preserves its read state and the updated badge on the destination page.
- **Mark all as read** clears the unread count after a successful save.
- Reloading or signing in again does not bring back an already-read notification's unread badge.
- Read failures remain visible to the user, and another user's unread notifications are unaffected.

## PF-003: Project and sprint start conditions for task execution

### Problem

Planning a project, sprint, or task must not make its work immediately executable. The user expects a sprint to start no earlier than its project, the project to be Active before sprint work starts, and users to be unable to start or complete tasks before the project and sprint have started.

### Behavior before implementation

Sprint creation and editing already validate that the sprint fits between the project's start date and deadline. Project date changes also check the existing sprint boundaries. These validations should be retained and made clear in the date picker.

The task timer and completion paths currently check access, assignment, and task workflow, but do not enforce a shared project-status and sprint-start-date gate. Sprints currently store their schedule without a separate manual Started status. This proposal adds execution rules; creating a sprint must remain distinct from starting its work.

### Proposed behavior

1. **Allow planning ahead.** The admin can create sprints and tasks while the project is in Planning. Creation alone does not start the project, sprint, or task.
2. **Respect project dates.** A sprint cannot start before the project's start date. For the first sprint, suggest the first valid working day on or after that date, accounting for shared holidays. Later sprints must also respect the existing overlap and project-deadline rules. Apply the same validation when editing dates.
3. **Require an Active project.** A sprint cannot become executable while its project is Planning, On hold, Completed, or Cancelled. Reaching a calendar start date does not automatically activate the project.
4. **Require the start dates to have arrived.** Even if the project is Active, task execution remains blocked until both the project start date and the assigned sprint start date have arrived. Compare dates using the application's configured timezone and the server's current time.
5. **Block premature task work.** Apply these checks to tasks and subtasks before starting or resuming a timer, submitting development work, or completing a task. Cover QA start/completion paths as well, so another workflow cannot bypass the gate. Pending proposals remain non-executable regardless of dates.
6. **Prevent alternate-entry bypasses.** Apply equivalent eligibility checks when accepting manual work entries or status changes that would record work before the project or sprint start. Keep safe actions such as stopping a running timer available. Historical corrections must not silently create work before the allowed start.
7. **Explain the block.** Show a clear reason, such as **Project is not Active**, **Project starts on 30 November**, or **Sprint starts on 2 December**. Disable the affected controls and enforce the same rules on the server, including requests from stale pages.
8. **Preserve the existing workflow after eligibility.** Date eligibility does not bypass assignment, branch, dependency, approval, or QA requirements. This proposal does not introduce an automatic project activation or a new prohibition on overdue work.

### Example

A project starts on **30 November 2026**, and its first sprint starts on **2 December 2026**.

- Before 30 November: work is blocked even if the admin has already marked the project Active.
- On 30 November or 1 December: work in that sprint remains blocked because the sprint has not started.
- On or after 2 December: the sprint's approved work can begin only if the project is Active and the existing task permissions and workflow checks pass.
- If the project is still Planning on 2 December, its work remains blocked until the admin activates it.

### Implementation decisions

- Sprint work becomes eligible automatically on its scheduled start date once the project is Active, as confirmed by the user. There is no manual Start sprint button.
- A task's own planned development start date remains informational; this change gates work on the project and sprint start dates.
- Moving a project out of Active pauses its running timers. Start/completion, issue transitions, manual entries, and time-correction writes share the project transaction used by status and schedule changes.
- Manual entry approvals and historical corrections require the project to be Active and the recorded work date to be on or after both start dates. To correct time on a finished project, the admin must first reactivate it.
- Admin-only parent/sibling planning snapshots are omitted from developer responses; the developer retains access to their own original proposal.

### Acceptance criteria

- Creating or editing a sprint before the project start date is rejected on both the client and server. Dates that violate the existing deadline or overlap rules remain invalid.
- Sprint planning remains available before project activation, without enabling task execution.
- A Planning project blocks work even when its project and sprint start dates are in the past.
- An Active project with a future project or sprint start date blocks starting, resuming, submitting, and completing its tasks and subtasks.
- Once both start dates have arrived and the project is Active, otherwise eligible work becomes available according to the chosen sprint-start policy.
- QA, manual-entry, and status-change paths cannot bypass the agreed start conditions, and ordinary users cannot bypass them through direct requests or stale UI.
- Rejected actions do not create timers, submissions, time entries, completion timestamps, or task status changes.
- Start-date boundary checks use the configured timezone consistently, including around local midnight.

## PF-005: Admin chatbot with guarded application actions

**Status:** Proposed. The user requested documentation now and will explicitly authorize implementation later.

**Full proposal:** [Admin assistant design](superpowers/specs/2026-11-24-admin-assistant-design.md).

Give the Admin a LangChain-powered, OpenAI-backed assistant that can perform every operation their Admin account is permitted to perform in the application. It must reuse the existing server actions/endpoints, shared Zod schemas, permissions, transactions, and business rules. It asks targeted questions for missing or ambiguous inputs and builds the payload from the answers rather than guessing required values.

The design includes a complete capability manifest, editable action previews, server-enforced approvals, session and resource authorization, prompt-injection defenses, idempotency, audit records, failure handling, and rate/cost limits. Credential workflows use secure controls so secret values never enter the model or ordinary chat history. The key provided in chat is not recorded; a replacement key must be configured server-side as `OPENAI_API_KEY` when implementation is authorized.

The recommended initial policy is direct read-only queries and preview/confirmation before every write. Confirmation policy, model/budget, retention, and UI placement remain explicitly proposed choices for review. TDD, full regression checks, and security/browser verification are required before release.

## Delivery verification

PF-004 fixes a timer display issue: previously, resuming displayed only the new running segment and appeared to restart at zero. The timer bar now adds approved closed work segments for the same user, task, and work type to the current active segment. Breaks are excluded, seconds are preserved, and development, rework, and QA totals stay separate. Stored segment start times and the continuous-run auto-pause cutoff are unchanged. Regression tests cover repeated breaks, task/user/type isolation, pending entries, and concurrent pause reads that could otherwise double-count a segment.

Implementation follows [the TDD plan](superpowers/plans/2026-11-24-proposed-features.md). Each behavior was introduced with failing regression tests before the fix. An independent code review identified six important findings; regression tests and fixes cover transaction serialization, proposal metadata visibility, older unread notifications, issue transitions, capacity/sibling context, and legacy proposal rejection history.

Live database records were not changed by this implementation. Schema additions are optional for existing records, and pre-upgrade pending proposals remain reviewable. Full automated checks and deployment results are recorded in the implementation plan.
