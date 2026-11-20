# TeamTrack

Team task & time management for a team of up to 10 — built from [`docs/TeamTrack-PRD.md`](docs/TeamTrack-PRD.md).

**Stack:** Next.js 15 (App Router, TypeScript) · MongoDB Atlas via Mongoose · Tailwind CSS v4 + shadcn/ui · Zod · Vitest + Testing Library.

## What's built — the whole PRD (Phases 1–3)

| Area | Highlights |
|---|---|
| Login & credentials | Username + password only, 5-strike lockout (15 min), 7-day "remember me" / 12 h sessions stored in the DB. **Team & logins**: create people, **Generate** readable passwords, **Reveal / Copy** (each reveal audited), reset, unlock, force logout, deactivate. Admin can change their own login. bcrypt + AES-256-GCM. |
| Projects | Start date + deadline (admin-only, with reason, history, member notification). **List** (tree with roll-ups), **Board** (drag-and-drop for the admin), **Timeline** (Gantt against the deadline), **Changes** (baselines v1 → vN, change requests, date changes), **Report** (estimate vs actual, QA loop, CSV). Header: % complete, hours, **projected finish vs deadline** and 🟢/🟡/🔴 health. |
| Planning | Hour-based forward scheduler across all projects (§5.10): per-person queues, blocked-by order → priority → manual order, capacity minus leave & holidays, over-estimate remainder, buffer-based health. **Change requests** with impact preview (new finish, health, whose queue grows) and a new baseline on apply. **Workload** (next 2 weeks, over-allocation in red) and **drag-to-reorder queues**. |
| Tasks & subtasks | One assignee, 0.25 h estimates, QA toggle, priority, "blocked by" links. Members propose subtasks; admin approves. Comments with @mentions, activity history. |
| Timer | Start / Pause (one-tap reason) / Resume / Complete, one per user, server clock, auto-pause at cutoff → review, midnight split, sticky timer bar. **Manual entries** and **time corrections** go to **Approvals**; originals are kept. |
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
| `MONGODB_URI` | Atlas connection string (include a database name, e.g. `/teamtrack`). In Atlas → Network Access, allow your IP (and `0.0.0.0/0` for Vercel). |
| `CREDENTIAL_ENC_KEY` | 32 random bytes, base64 — encrypts viewable passwords. **Never change it after users exist** or their stored passwords can't be revealed. |
| `SESSION_SECRET` | Random string (reserved). |
| `APP_TIMEZONE` | Defaults to `Asia/Kolkata`. |
| `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD` / `SEED_ADMIN_NAME` | The first admin is created on the first sign-in with these (or run `npm run seed`). Change the password afterwards from the account menu → *My login*. |
| `CRON_SECRET` | Protects `/api/cron` (Vercel sends it automatically). |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Optional browser push. |

## Deploy to Vercel

Import the repo, add the same environment variables and deploy. Sign in once with the seed admin credentials to create the admin. `vercel.json` schedules the daily job (auto-pause safety net, projection refresh, deadline/risk alerts, weekly backup reminder). In MongoDB Atlas → Network Access, allow `0.0.0.0/0` (Vercel has no fixed IPs on the free plan).

## Tests

```bash
npm test          # Vitest: domain rules, validation, UI logic & components
npm run typecheck
npm run lint
```

Business rules live as pure, tested functions in `src/lib/domain/` (workflow, timer, commit links, submissions, reports, dependencies, permissions, credentials, lockout). Server code in `src/server/`, server actions in `src/app/actions/`, UI in `src/components/`.
