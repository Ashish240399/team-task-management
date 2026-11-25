# Custom sprint duration and team allocations

Date: 2026-11-25

## Intent
Admins need short or long sprints whose working days can be divided between Development, QA and Deployment/DevOps. Both the form and Admin Assistant must support this.

## Design
- Preserve the default 10 working days and fixed 6 Development / 3 QA / 1 Deployment split, including all existing sprints.
- For durations other than 10, require explicit nonnegative whole-day team allocations totalling the duration. Zero omits that phase; at least one phase must have days. Phases keep their existing order: Development, QA, Deployment.
- Keep shared working-day and holiday rules and project bounds. Snapshot duration and allocations with working dates so later calendar changes do not move existing sprints.
- Show duration and, for custom durations, three allocation fields plus dated phase previews. Show only included phases in sprint summaries and task details.
- Validate task dates and capacity within the actual Development allocation. Reject schedules and sprint edits that leave committed work outside it; preserve safe explicit shifting by working-day position.
- Assistant create/edit operations accept the same duration/allocation fields, collect missing custom allocations and preview the actual phase dates before confirmation.

## Approaches
1. Extend the existing shared sprint domain and schema, then route UI and Assistant through it (recommended). This keeps validation consistent and preserves old records through default allocations.
2. Add a separate custom-sprint flow. This duplicates scheduling and Assistant behavior and creates divergent rules, so it does not fit the requirement.

## Verification
Use TDD for custom 5-day (4 Development / 1 QA / 0 Deployment), 6-day allocations, invalid totals, omitted phases, existing 10-day behavior, overlap/project bounds, task scheduling and Assistant preparation/execution. Run the full unit suite, typecheck, lint and build as available. Then use the authorized visible in-app browser to log in as admin, create and reload custom/default sprints, verify scheduling and Assistant creation, and clean up clearly identified test records.

## Scope
Use the existing Next.js, Mongoose and Vitest stack. Preserve admin permissions, confirmation flow and calendar semantics. Do not alter unrelated workflows. The user subsequently authorized pulling dev, pushing the verified change to main and live testing the Vercel deployment.
