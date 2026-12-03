# TeamTrack

Team task & time management for a team of up to 10 — built from [`docs/TeamTrack-PRD.md`](docs/TeamTrack-PRD.md).

**Stack:** Next.js 15 (App Router, TypeScript) · MongoDB Atlas via Mongoose · Tailwind CSS v4 + shadcn/ui · Zod · Vitest + Testing Library.

## What's built — the whole PRD (Phases 1–3)

| Area | Highlights |
|---|---|
| Login & credentials | Username + password only, 5-strike lockout (15 min), per-login signed tokens valid until the next **7:00 AM IST**, with revocable sessions stored in the DB. **Team & logins**: create people, **Generate** readable passwords, **Reveal / Copy** (each reveal audited), reset, unlock, force logout, deactivate. Admin can change their own login. bcrypt + AES-256-GCM. |
| Projects | Start date + deadline (admin-only, with reason, history, member notification). **List** (tree with roll-ups), **Board** (drag-and-drop for the admin), **Timeline** (Gantt against the deadline), **Changes** (baselines v1 → vN, change requests, date changes), **Report** (estimate vs actual, QA loop, CSV). Header: % complete, hours, **projected finish vs deadline** and 🟢/🟡/🔴 health. |
| Planning | Hour-based forward scheduler across all projects (§5.10): per-person queues, blocked-by order → priority → manual order, capacity minus leave & holidays, over-estimate remainder, buffer-based health. **Change requests** with impact preview (new finish, health, whose queue grows) and a new baseline on apply. **Workload** (next 2 weeks, over-allocation in red) and **drag-to-reorder queues**. |
| Tasks & subtasks | One assignee, 0.25 h estimates, QA toggle, priority, "blocked by" links. Members propose subtasks; admin approves. Comments with @mentions, activity history. |
| Timer | Start / Pause (one-tap reason) / Resume / Complete, independent concurrent task timers, server clock, auto-pause at cutoff → review, midnight split, sticky timer list. **Manual entries** and **time corrections** go to **Approvals**; originals are kept. |
| Submit & QA | GitHub/GitLab commit links validated live, fix description from #2, no reused commits, QA queue (no self-QA), Pass/Fail with reason, rework loop, full history. Admin can fix a mis-pasted link (audited). |
| Dependencies | Raise → acknowledge → deliver → resolve / "not yet", auto-Blocked, admin can turn one into a task for the provider. |
| Reports & metrics | Daily work report + day timeline, per-task time, **timesheet** (people × days, short days), **team scorecard** (estimate accuracy, within-estimate, QA first-pass, submissions to pass, rework, blocked, responsiveness, utilization, throughput — with sample sizes and trend vs previous period), **my performance**, project & QA-loop reports. **CSV everywhere.** |
| Notifications | In-app bell + optional **browser push** (installed PWA): assignments, mentions, QA results, dependencies, 80%/100% of estimate, deadline in 3 days / now at risk, date & scope changes, auto-pause, approvals, weekly backup reminder. |
| Admin | Settings (auto-pause, buffer, over-estimate %, tolerance, default schedule), holidays & leave, **Export all data (JSON)**, **audit log** viewer. |
| PWA | Installable on phone and desktop, offline app-shell page. |

## Run it

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000 — sign in with SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD
```

`.env.local`:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB replica-set connection string, including a database name, e.g. `/teamtrack`. Use Atlas or a local replica set as described below. In Atlas → Network Access, allow your IP (and `0.0.0.0/0` for Vercel). |
| `CREDENTIAL_ENC_KEY` | 32 random bytes, base64 — encrypts viewable passwords. **Never change it after users exist** or their stored passwords can't be revealed. |
| `SESSION_SECRET` | Random string (reserved). |
| `SESSION_SIGNING_SECRET` | Optional server-only signing secret (at least 32 characters). Defaults to a domain-separated key derived from `CREDENTIAL_ENC_KEY`. Changing it signs everyone out. |
| `APP_TIMEZONE` | Defaults to `Asia/Kolkata`. |
| `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD` / `SEED_ADMIN_NAME` | The first admin is created on the first sign-in with these (or run `npm run seed`). Change the password afterwards from the account menu → *My login*. |
| `CRON_SECRET` | Protects `/api/cron` (Vercel sends it automatically). |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Optional browser push. |

MongoDB must be a **replica set** (Atlas qualifies) or a sharded cluster. Planning writes use transactions to keep task, subtask, sprint, and change-request updates consistent. A standalone local `mongod` rejects these writes with `Transaction numbers are only allowed on a replica set member or mongos`.

For a new local development database, start MongoDB with `mongod --replSet rs0 --bind_ip localhost --dbpath <your-local-db-directory>`, then run `mongosh --eval 'rs.initiate()'` once and wait for the node to become primary. Set `MONGODB_URI=mongodb://localhost:27017/teamtrack?replicaSet=rs0` in `.env.local`. This setup is manual; the app does not initialize or reconfigure MongoDB.

## Deploy to Vercel

Import the repo, add the same environment variables and deploy. Sign in once with the seed admin credentials to create the admin. `vercel.json` keeps only the daily job (projection refresh, deadline/risk alerts, weekly backup reminder), which works on Vercel Hobby. Frequent timer maintenance runs externally through [GitHub Actions](https://github.com/Ashish240399/team-task-management/actions/workflows/timer-maintenance.yml). In MongoDB Atlas → Network Access, allow `0.0.0.0/0` (Vercel has no fixed IPs on the free plan).

The `Timer maintenance` workflow runs every five minutes, offset two minutes from the hour, and supports **Run workflow** for verification. Scheduled workflows use the repository's default branch (`main`). Configure repository variable `TEAMTRACK_BASE_URL` with the production origin (`https://teamtrack-inky-three.vercel.app`) and repository secret `TEAMTRACK_CRON_SECRET` with the same value as Vercel's `CRON_SECRET`. If rotating that secret, update both services and redeploy Vercel. The runner calls only `GET /api/cron/timers`, sends the secret in the authorization header, refuses redirects, times out after one minute, and logs only checked/paused counts. Failed requests fail the workflow visibly. The timer route rejects requests if its secret is unset. No Vercel upgrade or scheduler account is required.

GitHub schedule times are best effort and may be delayed during high load; the app grants the response hour from the saved reminder timestamp. See [GitHub's schedule documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). Test the runner with `npm run test:scheduler`.

The [Scheduler keepalive](https://github.com/Ashish240399/team-task-management/actions/workflows/scheduler-keepalive.yml) workflow prevents GitHub's 60-day public-repository inactivity shutdown. Every Monday it checks the default branch and creates an **empty maintenance commit** only when the latest commit is at least 30 days old. Normal weekly runs therefore refresh repository activity after 30–37 idle days, before the cutoff. The commit preserves the exact application file tree; a normal, non-forced push protects newer releases. It can trigger the existing Vercel Git integration to build that unchanged source. The separate keepalive job uses GitHub's automatically issued `GITHUB_TOKEN` with `contents: write`; the frequent timer job keeps read-only repository permissions. No personal token, extra secret, paid runner, or additional service is needed. Standard runners remain free while this repository is public. **Run workflow → force** is available to verify the empty-commit path immediately.

The keepalive needs Actions enabled and permission to push an empty commit to the default branch. If branch protection is introduced later, its policy must allow that bot update. GitHub scheduling delays still apply. If a workflow was explicitly disabled, enable it from its Actions page; the keepalive does not override a deliberate disable. See [GitHub's inactivity policy](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows) and [public-repository Actions billing](https://docs.github.com/en/actions/concepts/billing-and-usage).

Evening presence uses `APP_TIMEZONE` / the configured app timezone (default `Asia/Kolkata`):

- At 9 PM, developers with no active timers show **Offline** if they worked today, or **Not started** otherwise. Logged time is retained; active timers still show working.
- At 10 PM, timers started before that cutoff request confirmation. An open app shows a popup: **Are you still working on [task]?** Choose **Yes, keep working** to continue, or **No, pause at 10 PM** to stop immediately and exclude later time. Pending tasks are asked one at a time. The notification bell and optional browser push also deliver the reminder so developers can respond when the app is closed. Reading notifications, visiting a page, and polling do not confirm presence. A deliberate start/resume at or after 10 PM counts as confirmation for that evening.
- The developer has one hour from the reminder to confirm. Confirmation preserves the running segment, including the response window. Without a response, maintenance auto-pauses the timer, ends recorded time at 10 PM, recalculates minutes, and flags the entry for admin review. Resuming later starts a new segment, excluding the gap. Each task and QA timer is handled independently; the existing maximum-duration cutoff still applies.
- Maintenance normally runs every five minutes, subject to GitHub scheduling delays. Delayed reminder delivery grants a full hour from the saved reminder timestamp. Open timer bars check every 45 seconds; the dashboard refreshes every minute while visible. Background enforcement uses the scheduler even when every browser is closed. The assistant cannot perform presence confirmation on someone's behalf.

## Sprint planning

Open a project and use **Create sprint**. The **Sprints** tab is the default project view: each sprint shows its tasks, subtasks, progress, and delivery dates. Use the sprint filter within Sprints, List, Board, or Timeline; the selection is stored in the URL. Issues, Changes, Report, and the project header show project-wide information. Sprint names also appear on work cards, task details, and project reports/CSVs. An administrator can delete an empty sprint from its Edit dialog after confirming; move all its tasks and proposals first.

Each sprint snapshots **10 working days** from Settings → default working week and shared holidays:

- Days 1–6: development, with planned start/finish dates and hour estimates for tasks and subtasks.
- Days 7–9: QA and developer bug fixes, using the existing issues and rework workflow.
- Day 10: deployment.

Create a sprint before adding tasks. Subtasks inherit their task's sprint; approved subtasks roll their dates up to the task. The server rejects development dates outside the six development days and estimates above the assignee's available capacity, including personal leave. The timeline distinguishes planned development from the forecast; sprint cards warn when forecast work extends past its assigned date range or has no capacity. A task with subtasks can move to another sprint after explicitly confirming the date shift; changing a sprint's dates offers the same option and rechecks capacity. MongoDB Atlas transactions serialize changes to a project's plan and keep related updates together.

Developers see their assignments and unassigned work within their projects. Assignment is optional when creating tasks and subtasks, including through change requests and XLSX imports. A developer can choose **Take & start** on an unassigned To Do item, supply a branch, and become its assignee when the timer starts. The server validates their project membership and capacity and serializes pickup with other planning changes. Administrators see and manage all work; QA members retain testing access within their assigned projects. Shared sprint phase dates remain visible to project members.

To share read-only access with a Product Manager, sign in as admin, open **Team & logins → Add person**, enter their name and username, generate or enter a password, and select **Product Manager (read-only)**. Create the account and share its credentials directly. This standalone role can view all business pages, projects, tasks, QA, approvals, workload, team profiles, reports, settings, and audit history without project membership. Mutation controls are hidden and server actions reject changes. Assistant pages and APIs, password reveals, account management, and full database backups remain admin-only. PM accounts display **Read-only access** and do not contribute delivery capacity. An existing non-admin account can also be changed to this role through **Edit details**; its next request uses the updated permissions.

PMs and Admins can open **Projects → a project → Sprints → Download Excel** on any sprint. The workbook is one **Sprint Tasks** table with Project Name, Project Start Date, Project End Date, Sprint, Sprint Start Date, Sprint End Date, Tasks, Developer worked on, Estimated time(hr), Completed time(hr), and Status of the Task. Project End Date is the project deadline; Sprint End Date includes the sprint's QA/deployment days. Project and sprint details appear once in vertically merged cells alongside the task rows. Tasks and subtasks are adjacent rows, with subtasks indented beneath their parent. Task columns remain independently filterable; the native Excel table excludes the merged project/sprint cells. Developers are identified from approved development/rework logs and submissions, including handovers. Completed time means approved closed development + rework hours recorded so far. Each row shows its own hours; parent estimates are blank when approved subtask estimates already account for the plan, preventing double counting. Hours are numeric, calendar dates are formatted, and the table has filters and a frozen header. Data remains a read-only snapshot restricted to PMs and Admins.

Developers and administrators can run several task timers at once. Starting or resuming another task leaves existing tasks and timers running. **My work** is available to both roles and lists all their open assignments. The timer bar displays every active task with its own elapsed time, Pause and Complete controls; pausing or completing one task leaves the others running. Each timer records its full elapsed time independently, so overlapping task time is counted on each task and summed in reports. The admin live view shows every task a teammate is working on. Automatic cutoff applies separately to each timer, and deactivating a project pauses every timer in that project.

Developers can request new development dates for their own or unassigned tasks and subtasks from the item details. Dates must be working days within the existing sprint's Development phase. Every developer date change requires an administrator to approve it on the Approvals page. The current dates stay in effect while a request is pending. Approval rechecks access, capacity and the current schedule, and both requests and decisions are audited. Parent task dates follow approved subtask schedules.

Developers can propose tasks and subtasks with estimated hours, development dates, and an optional reason. An assigned developer can propose subtasks from the task's **Subtasks** tab before its sprint starts; admin approval is still required. The admin can edit the proposal before approval, review approved siblings and capacity warnings, and explicitly accept any increase in task hours or extension of dates. The original request and task plan remain available for comparison; approved changes on Active projects create a new baseline. Pending proposals do not affect committed work.

Commit links are optional when marking work complete, including resubmissions and work without QA. Each supplied commit still needs a valid link and description, and previously submitted commits cannot be reused. Resubmissions still require a fix description.

Work starts only when the project is **Active** and both the project and sprint start dates have arrived in the app's timezone. Sprint eligibility is automatic on that date. Starting, resuming, completing, QA decisions, and work-recording issue transitions enforce the same rule. Moving a project out of Active pauses running timers. Manual time and corrections must also respect the start dates and require an Active project, including when approving a request; reactivate a completed project before correcting its historical time. Overdue work remains allowed.

Opening Notifications marks the displayed notifications as read and updates the bell promptly. **Mark all as read** also clears older unread notifications outside the displayed list. Failed saves leave the notification unread and show an error.

Existing records are dummy data and are not automatically assigned to sprints. A separate command previews the project/work records that can be cleared:

```bash
npm run reset:project-data
```

After reviewing the database name and counts, explicitly execute the reset with:

```bash
npm run reset:project-data -- --confirm-reset-project-data
```

This clears projects, sprints, tasks, time logs, submissions, issues, dependencies, comments, activity, baselines, change requests, time corrections, and notifications. It preserves accounts, credentials, sessions, settings, leave/holidays, push subscriptions, and audit history. The app never runs this reset automatically.

## Import tasks from Excel

Administrators can open a live project and choose **Import XLSX** beside **Add task**. Create a sprint first. The upload panel shows the exact column order, an example row and field guidance. Download the project-specific template, enter tasks in its empty **Tasks** sheet, upload it, review the normalized tasks, and select **Confirm import**. Instructions, Examples and References are separate sheets and are never imported.

Keep these exact column headers in this order:

| Column | Required | Format / default |
|---|---|---|
| Title | Yes | Up to 200 characters; unique within the sprint |
| Sprint | Yes | Exact sprint name from References |
| Assignee Username | No | Leave blank for a project developer to take, or use an active project developer's username from References |
| Estimate Hours | Yes | Positive number in 0.25-hour steps, up to 500 and within development-date capacity |
| Development Start | Yes | `YYYY-MM-DD` or an Excel date cell |
| Development Finish | Yes | `YYYY-MM-DD` or an Excel date cell; on/after start, within sprint Development working days |
| Description | No | Plain text, up to 10,000 characters |
| Priority | No | `low`, `medium` (default), `high`, `critical` |
| QA Required | No | `yes` / `true` (default), `no` / `false` |
| Origin | No | `original` (default), `late_stakeholder`, `late_missed` |
| Requested By | No | Defaults to the uploading admin |
| Requested At | No | `YYYY-MM-DD` or an ISO timestamp with timezone; defaults to upload time, cannot be in the future |

Maximum **200 tasks and 2 MiB per XLSX upload** (16 MiB expanded archive). Formula cells, macros, external links, unknown headers and duplicate task titles in the same sprint are rejected. Blank formatted rows are ignored. Errors identify the Excel row and field. The import creates top-level tasks only, and never edits existing tasks or creates people, sprints or dependencies.

**The uploaded XLSX file is never saved to MongoDB or file storage.** It is read in request memory and discarded. The server keeps only normalized task fields in an admin/session-owned draft for up to ten minutes. Successful imports and explicit cancellations remove those draft fields; short-lived receipts prevent repeated confirmation from creating tasks twice. Import drafts are excluded from backup exports.

Imports are atomic: every task is created with existing planning, audit, activity and notification behavior, or no task is created. If project planning data changes after review, upload again for a fresh preview. A failed request can be retried using the same confirmation; the server returns an existing successful receipt rather than duplicating tasks.

In **Admin Assistant**, ask “Import tasks from an XLSX sheet into Demo.” The Assistant resolves the project and offers the same template/upload/review controls inside chat after **Confirm action**. Only completion counts enter chat; workbook bytes and task rows are never sent to the language model. The import is complete only after you confirm the reviewed tasks.

## Appearance and account

Use **Change theme** (the sun/moon icon in the header or on the sign-in page) to choose **Light**, **Dark**, or **System**. The choice is saved on this browser and restored after reload; System follows the device preference.

Administrators can use **Account menu → Change password**, or **Team & logins → their own card → Change password**. Enter the current password and a new password of at least eight characters, then confirm it. Other sessions are signed out after a password change; the current session keeps its existing 7:00 AM IST expiry. **My login** still supports username changes. Errors appear in the form and passwords never appear in audit details.

## Deployment updates

Production deployments expose a tiny uncached build-version check. Open pages check on opening, every 30 seconds while visible, and on focus/reconnection. A newer deployment shows a blocking **Refresh now** popup; it cannot be dismissed with Escape or an outside click. Refresh loads the latest build on the same page and preserves saved work, sessions and running timers; unsaved form changes are discarded. Stale initial loads automatically refresh once with loop protection. Offline checks never force an update. Tabs opened before this feature was installed must load this release once to receive future deployment notifications.

When the installed version already matches, checks do not refresh the page or download application bundles. A small authenticated version response is fetched; hidden tabs skip polling. Each check validates the active database session so revoked sessions cannot continue using the app.

Each successful sign-in issues a new signed token in a Secure, HttpOnly, SameSite cookie. It expires at the next **7:00 AM IST**, regardless of activity; signing in at or after that cutoff starts a session until the following morning. Logout revokes the token immediately, and signing in again replaces this browser's previous token. Protected APIs reject missing, legacy, expired and revoked sessions with an uncached 401; the frontend returns to sign-in. Existing users must sign in again after this authentication release. Static/PWA resources and sign-in remain public; cron uses its separate server bearer secret.

## Admin Assistant

Sprint creation defaults to **10 working days: 6 Development, 3 QA and 1 Deployment**. Admins can choose another duration and explicitly allocate its working days between Development, QA and Deployment / DevOps, using `0` for an unused phase. Allocations must be whole numbers and total the duration. Task and proposal dates stay within that sprint's Development allocation. The Assistant supports the same fields, for example: “Create a 5-working-day sprint in Demo starting 2026-11-30, with 4 Development days, 1 QA day and 0 Deployment days.” It previews the calculated phase dates before confirmation.

Admins can open **Admin → Assistant** at `/assistant` and perform supported Admin operations **inside chat**. The assistant uses LangChain with OpenAI to identify the operation, resolve actual records, and collect missing inputs from its shared schema. For example, “Create a project named Demo” keeps that name and asks for its start date, end date, project code and priority. Each answer updates the same server-owned draft. Once complete, the chat shows the exact values; use **Confirm action** or reply exactly `confirm` to execute the original application action. Corrections invalidate the earlier preview, and **Cancel** executes nothing.

Use **Attach file** to ask about a Markdown, PDF, or Excel (.xls or .xlsx) document. For a status report, choose **Update task statuses** and the project. Review each matched task, its current and proposed status, and the source evidence before confirming the batch. Ambiguous names, unknown tasks and parent tasks with subtasks appear in the skipped list. Each file can contain up to 30 task updates and be up to 2 MiB. Spreadsheet analysis covers the first 1,000 rows per sheet.

A developer can choose **Mark partial** when one part of their task is finished and another remains. Parents with a mix of finished and unfinished subtasks show **Partial** automatically. Under **Need something**, choose **Someone outside the project** to track a stakeholder or team by name. The requester can record acknowledgement and delivery for that contact.

Calendar fields use `YYYY-MM-DD`. Serialized UTC midnight dates from record lookups are normalized recursively, including nested planning changes; timestamps such as `requestedAt` retain their time. Unknown tool fields are returned to the model with the exact contract for bounded repair within the same turn. The Admin is asked for missing values or unresolved intent. Invalid calendar dates and conflicting inputs remain blocked, and existing drafts retain their known answers when corrected.

The executable registry covers projects, sprints, tasks/subtasks, proposals, planning, branches/timers/work/QA, issues/comments, dependencies, time/approvals, people/access, leave/work schedules, settings, notification listing/read states, reports, backups and signout. Existing actions still enforce assignment, authorship, self-QA, project/sprint timing, capacity and workflow restrictions. No form redirect is required to finish an ordinary action. Passwords use dedicated secure inputs in the chat card; generated/revealed passwords appear only in a private panel that clears after 30 seconds. Browser push and backup/CSV downloads use controls directly in chat, and are labelled as waiting for browser action until used. Push controls enforce the confirmed enable/disable direction. All six existing report CSV formats share the same builders as the original report buttons and download without sending their file contents to the model.

To enable it in a test environment, set these **server-only** environment variables and restart the app:

```dotenv
ADMIN_ASSISTANT_ENABLED=true
OPENAI_API_KEY=<replacement key from your OpenAI account>
OPENAI_MODEL=gpt-6.2-astra
```

The integration uses the Responses API with provider response storage disabled, a 4,000-token chat output cap (8,000 for document analysis), no automatic provider retries, and no external tracing. Unset `LANGCHAIN_TRACING` and disable `LANGCHAIN_TRACING_V2`/`LANGSMITH_TRACING`; the assistant refuses traced configurations. GPT-6.2 Astra is the default when OPENAI_MODEL is empty. An override must support Responses tool calling, structured outputs and the file inputs you use. No live model or database calls are used in automated assistant tests; validate your selected model in a test environment before enabling it for users. Set `ADMIN_ASSISTANT_ENABLED=false` to turn chat off.

Conversations and commands belong to the current Admin **and session**. Chats retain at most 20 conversational turns plus one final confirmation/cancellation, expire after 7 days, and can be cleared even when chat is disabled. A new session cannot restore an old session's chats. MongoDB TTL indexes delete expired data asynchronously; reads exclude expired records immediately. Command previews expire after 10 minutes. Relevant messages and bounded read results are sent to OpenAI; passwords and private password results never enter model context, public drafts or ordinary history. Common pasted credentials are also redacted as a best-effort defense. Assistant transcripts, command records, rate limits and future checkpoint collections are excluded from application data exports.

Chat accepts same-origin JSON messages (16 KiB / 4,000 characters) or multipart requests with an attachment. Requests share a persistent budget of 10 requests per Admin per minute. A model turn has at most eight calls and ten tool calls, a bounded conversation/draft context, bounded result sets, and a 55-second cancellation deadline. This allows a task request to resolve its project, sprint and assignee before preparing a draft. Atomic conversation leases prevent concurrent replies from overwriting history. The model can describe/prepare registered operations and run registered read queries; it cannot approve or execute a mutation, invent an endpoint, or access arbitrary HTTP/database/filesystem tools. Fresh session and Admin checks apply throughout.

Confirmation atomically claims the owned command ID and revision. A shared MongoDB transaction validates the current resource fingerprint and conditional requirements, invokes the existing action, and records its sanitized result. Nested project-planning actions reuse the same transaction and defer push delivery until commit. Failed returned actions abort the outer transaction. Changed records require a fresh review; repeated confirmations return the recorded outcome instead of repeating a business write. Unknown outcomes are never automatically retried. Explicitly supplied values are stored separately from hydrated defaults, so a refreshed preview preserves unrelated newer edits. Sprint previews show derived phase dates and work shifts and include relevant holidays/leave in their fingerprint. Successful actions retain the application's audit, notifications and cache invalidation; original business audit rows carry the assistant command ID for correlation.

See the [action execution plan](docs/superpowers/plans/2026-11-24-admin-assistant-actions.md) and original [design](docs/superpowers/specs/2026-11-24-admin-assistant-design.md). Configuration never goes in browser bundles or Git. Automated tests use controlled provider/database transports, including a complete multi-turn project conversation through the real route/agent/command/adapter layers. Validate the selected model and database deployment in a test environment before production use; the existing forms remain available alongside chat.

## API failures

Other project backends can report their failed HTTP requests (`4xx` and `5xx`) to TeamTrack. Admins and developers assigned to the project see them under **Projects → project → API Failures**, can open the redacted request and response, and can **Mark completed**. Admins can also **Delete** a failure permanently. Open failures are deleted 14 days after they occur; completed ones 3 days after the first completion.

Reporting is off until `API_FAILURE_SOURCES` is set (see `.env.example`). To connect a backend, create a key per backend and environment, send events, and verify the result by following the [API failure reporting guide](docs/api-error-reporting.md). Failure records are excluded from the JSON backup, cleared by `npm run reset:project-data`, and purged when their project is deleted.

## Tests

```bash
npm test          # Vitest: domain rules, validation, UI logic & components
npm run typecheck
npm run lint
npm run test:e2e:task-import # builds the app, starts disposable MongoDB + Chromium, then cleans up
```

Business rules live as pure, tested functions in `src/lib/domain/` (workflow, timer, commit links, submissions, reports, dependencies, permissions, credentials, lockout). Server code in `src/server/`, server actions in `src/app/actions/`, UI in `src/components/`.
