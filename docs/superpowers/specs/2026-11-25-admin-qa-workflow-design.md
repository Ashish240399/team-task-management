# Admin deletion and QA workflow

The admin must be able to delete projects, sprints, tasks and subtasks. Adding a task to an active project's sprint must support original PRD scope. Project QA members test submitted work and report issues; development assignments require a developer role.

## Approach

Extend the existing Next.js actions, shared permission helpers and MongoDB planning transactions. UI-only changes would leave direct action calls unprotected. Soft deletion would require changing every reporting, timer and planning query, so use transactional deletion with explicit confirmation and an audit snapshot.

- Add task remains available on active projects and defaults to Original (PRD). Explicit change requests remain available for scope changes.
- Users with `member` or `admin` roles can receive development work. A user with only `qa` cannot receive or perform development work, including through legacy assignments. Combined developer/QA roles retain both capabilities with the existing self-testing restriction.
- QA can view project tasks at any stage (user clarification). QA cannot perform development actions or change status before the developer submits the task for testing. QA starts testing, records issues and finishes testing through the existing workflow.
- QA must start or resume the testing timer on the task and current submission before logging issues, verifying/reopening/dismissing them, or finishing testing. Paused testing offers Resume QA. Both QA and the developer retain the issue list; unresolved issues return work to the developer, fixed issues require retesting, and the cycle continues until QA passes.
- Regression testing of finished work also begins with Start QA and its timer; it cannot bypass time tracking. Existing project execution and self-testing checks apply.
- Deleting a task includes its subtasks. Deleting a sprint includes its tasks and subtasks. Deleting a project includes all of its project data. Confirmation copy explains that time logs, submissions, issues and comments are removed too. Audit history and unrelated projects and users are preserved.
- Deletion runs under the project's existing planning lock and transaction. Remove timers and dependent records, clear planning blockers and provider links on surviving tasks, recompute surviving parents, and preserve a deletion audit snapshot.

No dependency or database schema changes are required. Work happens only in TASK-028's worktree, and the resulting PR targets `dev`.

## Developer task creation follow-up

Developers can propose tasks in their own live projects through the project header or a sprint. Proposals use the selected sprint and requested development dates, are assigned to the proposer on the server, and require QA. QA-only members cannot create development work. Admin direct creation remains available.

Pending tasks remain visible with their proposal state and appear in the admin's Approvals queue. They cannot start execution, raise dependencies, receive subtasks or contribute to committed capacity, progress, baselines or timeline bars. An admin can edit the title, description, estimate and dates before approval, or reject with a reason. Approval revalidates current project membership, developer eligibility, sprint dates and capacity; the developer is notified of the decision. Existing subtask impact and remainder approval rules remain intact.

## Decisions and validation

Deleting a populated sprint removes its work; it does not leave unscheduled tasks behind. Logged time is deleted only as part of the explicit destructive confirmation. Deletion audit snapshots retain the removed project/task records while previous baselines and change requests remain historical records when only work is deleted.

Focused regression tests cover role checks, original-scope entry, active-timer requirements, deletion cleanup, authorization, confirmation/cancellation, navigation and assistant adapters. Full-suite, lint/type and production-build checks are required before the PR.
