# Optional completion and proposal fields — verification

Verified on 26 November 2026 after integrating the latest `origin/dev` changes for XLSX imports and optional assignment.

## Automated checks

- Full Vitest suite: 155 files, 1,636 tests passed.
- TypeScript type check: passed.
- ESLint: passed.
- Regression cases cover completion without commits, including resubmissions; validation of supplied commits; proposals without reasons; and assigned developer subtask proposals before sprint start.

## Browser pane checks

Used the actual local Next.js app, real authentication and server actions, and a disposable MongoDB 8.0.9 replica set. No production records or credentials were used.

1. Signed in as a project developer. On a task in a sprint starting 30 November, Start was disabled with the sprint-start message. The developer could open Subtasks and submit a subtask with a blank reason. It appeared as a pending proposal.
2. Created a task proposal in the future sprint with a blank reason. It appeared in the project as pending admin approval.
3. Opened Mark complete on an in-progress task. Empty commit fields allowed submission. Entering a branch URL instead of a commit URL disabled submission and displayed the validation error. Clearing it allowed completion without commits; the task became Done, with submission #1 shown in history as QA not required.
4. Submitted a second task without commits with QA enabled. It became Ready for QA.
5. Completed a subtask without commits and without QA. It became Done.
6. Signed in as admin and approved the reason-free subtask proposal. Approval succeeded, preserved the parent's remaining scope, and Start remained disabled until the future sprint date.
7. Approved the reason-free task proposal from Approvals. Approval succeeded and the queue became empty.

The browser reported an existing invalid `<div>` nesting inside a `<p>` on My work's StatCard/Progress rendering. That component is unchanged by this fix; the warning did not prevent the tested flows. Production deployment behavior was not tested.

## Deployment follow-up

Vercel blocked the first `dev` and `main` deployments before building and linked to its account/commit-author configuration guidance. The commits used a machine-local email, which is the likely attribution issue. The last successful production commit at the time of inspection was `ff07c87`.

The fixes are already merged into `main`. Merge this documentation follow-up from `dev` using GitHub's **Create a merge commit** option while signed in as the repository owner to trigger a fresh production deployment with a GitHub-attributed merge commit. Verify that the resulting Vercel deployment reaches **Ready** before treating the changes as live.
