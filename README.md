# TeamTrack

Team task & time management for a team of up to 10 — built from [`docs/TeamTrack-PRD.md`](docs/TeamTrack-PRD.md).

**Stack:** Next.js 15 (App Router, TypeScript) · MongoDB Atlas via Mongoose · Tailwind CSS v4 + shadcn/ui · Zod · Vitest + Testing Library.

## What's built (PRD Phase 1 — the core daily loop)

| Area | Highlights |
|---|---|
| Login & credentials | Username + password only, 5-strike lockout (15 min), 7-day "remember me" / 12 h sessions stored in the DB. Admin **Team & logins** page: create people, **Generate** readable passwords, **Reveal / Copy** (every reveal audited), reset, unlock, force logout, deactivate. Passwords stored as bcrypt hash + AES-256-GCM copy. |
| Projects | Start date + deadline required; only the admin changes them, with a reason, kept in **History** and notified to members. List (task → subtask tree with roll-ups) and Board views. |
| Tasks & subtasks | One assignee, estimate in 0.25 h steps, QA required toggle, priority. Members can **propose a subtask**; admin approves with an estimate. Comments with **@mentions**. Activity log per item. |
| Timer | Start / Pause (one-tap reason) / Resume / Complete. One timer per user (confirm to switch), server clock only, **auto-pause after 10 h** flagged for review, **midnight split** (IST). Sticky running-timer bar on every screen (above the tab bar on phones). |
| Submit & QA loop | **Mark complete** = paste GitHub/GitLab commit links (validated live, shows *GitHub · org/repo · a1b2c3d*), description per commit, **fix description required from #2**, no re-used commits, "Ready for QA?". QA queue hides your own items; Pass → Done, Fail (reason) → back to the same developer → **Start rework**. Full history: *QA said X → fixed by Y*. |
| Dependencies | Raise from an item (person, what, needed-by, keep working in parallel?). Open → Acknowledged → Delivered → Resolved (or "Not yet"). Item auto-**Blocked** until resolved. |
| Dashboards | **Admin:** projects, who's working now / on break, today's hours, needs-attention (over estimate, auto-paused timers, deps > 2 days, proposed subtasks). **My work:** grouped by what to do next, today/week hours, "requested from me". **QA queue.** |
| Reports | **Daily work report** with day timeline bar, breaks by reason, tasks, utilisation, CSV export. **Per-task time report** (dev / rework / QA, estimate vs actual, segments) in the item drawer. |
| Notifications | In-app bell (polled every 45 s) for assignments, mentions, QA results, dependencies, date changes, auto-pause, proposals. |

Phase 2 (timeline projection & health, change requests/baselines, metrics & scorecard, timesheet, manual time & corrections, leave) and Phase 3 (push, Gantt, drag-and-drop, audit viewer, settings UI) are next.

## Run it

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run seed                 # creates the one admin account
npm run dev                  # http://localhost:3000
```

`.env.local`:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | Atlas connection string (include a database name, e.g. `/teamtrack`). In Atlas → Network Access, allow your IP (and `0.0.0.0/0` for Vercel). |
| `CREDENTIAL_ENC_KEY` | 32 random bytes, base64 — encrypts viewable passwords. **Never change it after users exist** or their stored passwords can't be revealed. |
| `SESSION_SECRET` | Random string (reserved). |
| `APP_TIMEZONE` | Defaults to `Asia/Kolkata`. |
| `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD` / `SEED_ADMIN_NAME` | Used once by `npm run seed`. |
| `CRON_SECRET` | Optional; protects `/api/cron` (Vercel sends it automatically). |

## Deploy to Vercel

Import the repo, add the same environment variables, deploy, then run `npm run seed` locally against the production `MONGODB_URI` once. `vercel.json` schedules the daily auto-pause safety check.

## Tests

```bash
npm test          # Vitest: domain rules, validation, UI logic & components
npm run typecheck
npm run lint
```

Business rules live as pure, tested functions in `src/lib/domain/` (workflow, timer, commit links, submissions, reports, dependencies, permissions, credentials, lockout). Server code in `src/server/`, server actions in `src/app/actions/`, UI in `src/components/`.
