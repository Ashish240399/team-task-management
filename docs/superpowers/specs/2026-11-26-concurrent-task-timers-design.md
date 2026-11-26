# Concurrent task timers

The team lead wants developers and administrators to work on several tasks during the same build. Starting another task must leave every existing timer running. Each task records its own elapsed time, including overlapping time; completing or pausing one task affects only that task.

## Approach

Extend the existing timer model and work controls to accept an item target and return all active timers. Reuse project membership, execution dates, branch, capacity, submission and QA validation. A single focused timer would leave other tasks without elapsed time, which the user explicitly declined. A shared timer divided among tasks would change the requested independent accounting.

## Behavior

- Developers can take several eligible unassigned project tasks; admins have the same concurrent timer behavior.
- One active timer per user and work item. Starting a second task needs no switch confirmation and never pauses another task.
- The timer bar shows every active task, its elapsed time, and its own pause/complete controls. Work cards identify each running task. My work remains the consolidated task list and is discoverable in admin navigation.
- Missing-target legacy pause is allowed only when exactly one timer exists; ambiguity cannot silently select a timer.
- Completion, QA actions, dependency blocking, automatic cutoff and project deactivation close only the applicable timers. Project deactivation closes all timers in that project.
- The admin live view lists all current tasks. Time reports sum independently recorded task time, so overlapping timers contribute to each task.
- Manual entries and correction checks allow overlap across different tasks while still rejecting duplicate overlapping time on the same task.
- Assistant commands retain their normal confirmation/authorization boundary, support targeted pause and no longer request a timer switch.
- No new dependencies or authentication changes. Do not start real project work merely to test the feature.

## NSA planning work

The live admin session was already authenticated. The user chose a 96-hour development budget: two developers × eight hours × six development days. Three QA/bug-fix days and one deployment day remain reserved. All 104 tasks in Sprints 1–3 were re-estimated through change requests. Quarter-hour rounding first capped each development day at 16 hours, then nine allocations were further reduced so tasks can be split into two daily groups of at most eight hours.

| Sprint | Tasks | Previous hours | Saved hours | Development capacity |
| --- | ---: | ---: | ---: | ---: |
| 0 | 2 | 12.5 | 12.5 | 80 |
| 1 | 44 | 232 | 96 | 96 |
| 2 | 34 | 194 | 95.5 | 96 |
| 3 | 26 | 167 | 90.5 | 96 |

Project planned hours are now 294.5. These are capacity allocations derived from existing relative estimates; they are not independently validated engineering effort estimates. Tasks remain available for developers to take. Existing dates, ownership and logged time were preserved.

## Verification

Use TDD for behavioral changes: capture failures against the original implementation, implement the minimum change, and rerun. Cover simultaneous start, duplicate prevention, targeted pause/completion, all timer displays, accumulated elapsed time, QA target checks, independent cutoff, admin visibility and assistant target handling. Run the complete test suite, typecheck, lint and build before opening a PR to dev. The live NSA changes were read back and all 104 estimates matched the saved plan.
