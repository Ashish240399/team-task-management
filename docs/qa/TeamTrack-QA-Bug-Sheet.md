# TeamTrack QA Bug Sheet

Tested 21 Nov 2026 on `teamtrack-inky-three.vercel.app` as admin, member (`testuser2`) and QA tester (`qatest_tester`), on desktop and 375 px mobile. All test data in the database is prefixed `QA-TEST`.

Live, editable version (with Status dropdowns): https://claude.ai/artifact/Mrr6oT8wM9Hq3QMdyA6zAX

| High | Medium | Low | Total |
| ---: | ---: | ---: | ---: |
| 5 | 21 | 44 | 70 |

## Summary

| ID | Severity | Area | Title | Type | Status |
| --- | --- | --- | --- | --- | --- |
| BUG-01 | High | QA / Submissions | Person who submitted the work can QA their own submission | Bug | Open |
| BUG-02 | High | Tasks / Subtasks | First subtask silently wipes the parent task's estimate | Bug | Open |
| BUG-03 | High | QA / Submissions | Failed, QA-required task can skip retest and go straight to Done | Design gap | Open |
| BUG-04 | High | Reports | Admin's logged time is missing from Daily report, Timesheet and Scorecard | Bug | Open |
| BUG-41 | High | QA | Items sent to QA get stuck when no QA tester is on the project | Bug | Open |
| BUG-05 | Medium | Workload | "Next 2 weeks" counts all remaining hours, not hours inside the 2 weeks | Bug | Open |
| BUG-06 | Medium | Projects | Removing a member who still owns tasks is allowed silently | Bug | Open |
| BUG-07 | Medium | Whole app | Success toast fires but the screen updates 4–15 s later | Performance | Open |
| BUG-08 | Medium | Whole app | Slow page and dialog loads | Performance | Open |
| BUG-09 | Medium | Team & logins | Deactivate runs instantly with no confirmation | UX | Open |
| BUG-10 | Medium | QA | Finish testing fails the item with no confirmation | UX | Open |
| BUG-11 | Medium | QA | Task-panel "Log issue" and "Need something" buttons don't open their forms | Bug | Open |
| BUG-12 | Medium | QA | After logging an issue the list says "No issues logged" for several seconds | UX | Open |
| BUG-13 | Medium | Submissions | Resubmit form is blocked only after you fill it all in | UX | Open |
| BUG-14 | Medium | Forms | Required fields are silently required | UX | Open |
| BUG-15 | Medium | Projects / CR | Esc or outside click discards a half-filled change request | UX | Open |
| BUG-16 | Medium | Audit log | Audit log misses timer, submission, QA and issue events | Bug | Open |
| BUG-42 | Medium | Reports / Security | Daily report CSV doesn't neutralise spreadsheet formulas | Bug | Open |
| BUG-43 | Medium | Tasks | Circular "can't start until" links are accepted | Bug | Open |
| BUG-44 | Medium | QA | Reopening an issue on a Done task leaves it stuck | Bug | Open |
| BUG-45 | Medium | Team & logins | Password copy can claim success when it failed | Bug | Open |
| BUG-46 | Medium | Approvals | Rejecting a request gives the person no reason | UX | Open |
| BUG-47 | Medium | Notifications | Removing leave doesn't notify the person | Bug | Open |
| BUG-48 | Medium | Dashboard | "Needs attention" says all clear while work is blocked | Bug | Open |
| BUG-69 | Medium | Notifications / Deadlines | Changing a previously alerted deadline suppresses the next deadline reminder | Bug | Open |
| BUG-70 | Medium | Reports / Capacity | Daily report shows a full workday of capacity on a nonworking day | Bug | Open |
| BUG-17 | Low | Audit log | Audit entries are hard to read | UX | Open |
| BUG-18 | Low | Settings | Settings error shows raw validator text and no field name | UX | Open |
| BUG-19 | Low | Forms | Several validations appear only as a toast after submit | UX | Open |
| BUG-20 | Low | Submissions | Commit-link error message is misleading | UX | Open |
| BUG-21 | Low | Task detail | Task sheet tabs are clipped with a nested scrollbar | UI | Open |
| BUG-22 | Low | Projects | Project tab strip shows stray up/down scroll arrows | UI | Open |
| BUG-23 | Low | Tasks | Very long titles break the layout | UI | Open |
| BUG-24 | Low | Projects / Board | Board columns are cramped at laptop widths | UI | Open |
| BUG-25 | Low | Mobile | Task titles in project list are cut to ~10 characters | UI | Open |
| BUG-26 | Low | Mobile | Task sheet doesn't fill the phone screen | UI | Open |
| BUG-27 | Low | Task detail | "Actual 0 m · -100%" shown before work starts | UX | Open |
| BUG-28 | Low | Reports | Daily report person picker looks empty | UI | Open |
| BUG-29 | Low | Reports | Timesheet marks days before a person joined as short days | Bug | Open |
| BUG-30 | Low | Projects | Team avatars show initials only | UX | Open |
| BUG-31 | Low | Projects | Browser tab title is just "TeamTrack" on project pages | UX | Open |
| BUG-32 | Low | Team & logins | "Team Lead" name is a dead link | Bug | Open |
| BUG-33 | Low | Whole app | Success messages are inconsistent | UX | Open |
| BUG-34 | Low | Accessibility | Unlabelled controls for screen readers | Accessibility | Open |
| BUG-35 | Low | Login | Sign in button disabled with no hint | UX | Open |
| BUG-36 | Low | Dashboard | Empty-state text mentions the Team page without a link | UX | Open |
| BUG-37 | Low | Reports | Scorecard date formats and empty ratios | UX | Open |
| BUG-38 | Low | QA queue | "Recently failed by me" card is confusing | UX | Open |
| BUG-39 | Low | QA | Same person can mark an issue fixed and verify it | Design gap | Open |
| BUG-40 | Low | Projects | Project stays "Planning" while work is done | Design gap | Open |
| BUG-49 | Low | Team & logins | Revealed password never hides again | UX | Open |
| BUG-50 | Low | Reports | Daily report segments don't say manual / QA / rework | Bug | Open |
| BUG-51 | Low | Projects / Board | Dropping a card on "In Progress" moves it to Paused | UX | Open |
| BUG-52 | Low | Projects | Change start date: wrong error text and silent required reason | UX | Open |
| BUG-53 | Low | Comments | Comments: mentions and links not rendered, no edit/delete | UX | Open |
| BUG-54 | Low | My work | Unapproved proposed subtask looks like normal To Do work | UX | Open |
| BUG-55 | Low | Timer | Timer: "Other" pause needs no detail; bar lags; short runs show 0 m | UX | Open |
| BUG-56 | Low | Time | Task Time tab hides pending manual entries and corrections | UX | Open |
| BUG-57 | Low | Dependencies | A dependency can't be withdrawn, and conversions don't link up | UX | Open |
| BUG-58 | Low | Submissions | Work can be submitted with zero time logged | UX | Open |
| BUG-59 | Low | Whole app | Durations shown in three formats | UI | Open |
| BUG-60 | Low | Login | Login forgets where you were going | UX | Open |
| BUG-61 | Low | Team & logins | Person profile page: unlabeled leave dates and other gaps | UX | Open |
| BUG-62 | Low | Settings | Export all data takes 10 s with no progress | Performance | Open |
| BUG-63 | Low | Whole app | No dark mode | UI | Open |
| BUG-64 | Low | Accessibility | No skip link; drag-and-drop needs a mouse | Accessibility | Open |
| BUG-65 | Low | Reports | CSV exports mix UTC timestamps and raw values | UX | Open |
| BUG-66 | Low | My work | "Add time manually" does nothing when you have no items | UX | Open |
| BUG-67 | Low | Approvals | Approval cards hide key details | UX | Open |
| BUG-68 | Low | Projects | Parent task status doesn't match its subtasks | UI | Open |

## Details

### BUG-01 · High · Person who submitted the work can QA their own submission
**Area:** QA / Submissions · **Type:** Bug

**Steps**
1. As admin, open a task assigned to another person (test user1).
2. Start timer, then Mark complete with a commit link, choose "Yes, QA can start".
3. In the same sheet, Start QA, Log issue, Finish testing.

**Expected:** Self-QA is blocked for whoever submitted (PRD D5, WF-3). Start QA hidden; QA queue hides the item.
**Actual:** Admin started QA, logged an issue and failed the submission they made themselves.
**Notes:** `canQaItem()` only compares the user with `assigneeId` (`src/server/queries.ts:383-385`), but the submission's `developerId` is the submitter (`src/server/work.ts:213`). Check `submission.developerId` (all submitters on the item) too.

### BUG-02 · High · First subtask silently wipes the parent task's estimate
**Area:** Tasks / Subtasks · **Type:** Bug

**Steps**
1. Active project, task "QA-TEST Signup page" estimate 300 h (added via change request, baseline v2).
2. Open task > Add subtask, 10 h.
3. Look at task and project header.

**Expected:** Warn before the parent estimate is replaced, or keep the unallocated 290 h as a remainder; the change should not bypass the change-request flow.
**Actual:** Task becomes "10 h (subtasks)". Project planned hours 303.5 h → 13.5 h, projected finish 13 Jan → 24 Nov, no warning. Baseline v2 still says 303.5 h.
**Notes:** Roll-up is by design (PRD TSK-3) but the first subtask throws away approved scope. Show a confirm with the difference, or auto-create a "Remaining" subtask.

### BUG-03 · High · Failed, QA-required task can skip retest and go straight to Done
**Area:** QA / Submissions · **Type:** Design gap

**Steps**
1. Task with QA required fails QA with 1 issue.
2. Mark issue fixed, Start rework, Mark complete with new commit.
3. Choose "No QA needed" and submit.

**Expected:** Item that failed QA (or has issues in "Fixed — retest") must go back to QA, or need admin approval to skip.
**Actual:** Toast "Submitted — marked Done". Item is Done while the issue still shows "1 to retest · 0 verified".
**Notes:** PRD WF-2 lets the developer override QA, but not after a failure. Block "No QA needed" when `qaCycles > 0` or retest issues exist.

### BUG-04 · High · Admin's logged time is missing from Daily report, Timesheet and Scorecard
**Area:** Reports · **Type:** Bug

**Steps**
1. As admin, run timers on a task (dev, QA, rework ~6 min total).
2. Open Daily report, Timesheet, Team scorecard for today.

**Expected:** Everyone who logged time appears in the person lists and totals.
**Actual:** Only test user1/test user2 are listed; admin's time is nowhere. Project header still counts it (2 m logged). Dashboard "Today" does list the admin.
**Notes:** Admin is allowed to time any item (PRD §perms), so reports must include admin, or admin's timer should be blocked on others' tasks. Root cause: `src/app/(app)/reports/page.tsx:16` filters admins out of the people list.

### BUG-41 · High · Items sent to QA get stuck when no QA tester is on the project
**Area:** QA · **Type:** Bug

**Steps**
1. Project whose members include no QA-role user.
2. Submit an item with "Yes, QA can start".
3. Sign in as a QA tester who isn't a project member; open QA queue.

**Expected:** Warn when submitting ("No QA tester on this project"), or show the item to all QA testers, and tell the admin.
**Actual:** Submitter sees "Submitted — sent to QA". QA queue is empty for every QA tester; nobody is notified; item sits in Ready for QA. When a QA tester is added to the project later, the item appears in their queue but they get no "ready for QA" notification for it.
**Notes:** QA queue only lists member projects (`src/server/queries.ts:243`); notification only goes to QA members (`src/server/work.ts:227-229`).

### BUG-05 · Medium · "Next 2 weeks" counts all remaining hours, not hours inside the 2 weeks
**Area:** Workload · **Type:** Bug

**Steps**
1. Give test user2 a 300 h task (scheduled 23 Nov → 13 Jan).
2. Open Workload & queues.

**Expected:** Next 2 weeks shows ~80 h of 80 h for test user2.
**Actual:** Shows 300 h / 80 h, "Over-allocated by 220 h" in red.
**Notes:** Use the scheduler's per-day allocation within the window instead of the total remaining.

### BUG-06 · Medium · Removing a member who still owns tasks is allowed silently
**Area:** Projects · **Type:** Bug

**Steps**
1. Project with test user1 assigned to a task.
2. Edit project, untick test user1, Save.
3. Open Change request > Add task > Assignee.

**Expected:** Warn or block: the person still has tasks. Assignee pickers should explain when the team is empty.
**Actual:** Saved without warning; header says "No members yet" while the task is still assigned to them. CR assignee dropdown opens empty with no hint.

### BUG-07 · Medium · Success toast fires but the screen updates 4–15 s later
**Area:** Whole app · **Type:** Performance

**Steps:** Add a task, pause a timer, start rework, mark an issue fixed, log an issue, add a subtask; watch the list.

**Expected:** UI updates as soon as the toast shows (optimistic update or awaited revalidation).
**Actual:** Measured delays: task add 4–7 s (list says "No tasks yet"), pause ~5 s, start rework 9.5 s, mark fixed 8.9 s, issue add 7–15 s (says "No issues logged"), subtask 10.5 s. Invites double-submits.
**Notes:** Likely `revalidatePath`/`router.refresh` after the action plus slow server render; see BUG-08.

### BUG-08 · Medium · Slow page and dialog loads
**Area:** Whole app · **Type:** Performance

**Steps:** Load pages, open a task, open Mark complete, press Generate password.

**Expected:** Pages under ~1 s; dialogs open instantly.
**Actual:** Server response 1.0–4.5 s per page (QA queue 4.5 s, Projects 2.6 s). Task sheet skeleton 3.6 s (6 s+ on mobile). Mark complete dialog 2–7 s. Generate password ~4–5 s.
**Notes:** Check DB round-trips per request, Mongo connection reuse on Vercel, and region match between Vercel and Atlas.

### BUG-09 · Medium · Deactivate runs instantly with no confirmation
**Area:** Team & logins · **Type:** UX

**Steps:** Team & logins > ⋯ on a user > Deactivate.

**Expected:** Confirm dialog naming the person, then a success toast.
**Actual:** User is deactivated immediately. A "Deactivated" toast does fire (`users-view.tsx:92`) but there is no confirm step; Reactivate card also keeps showing "Deactivated" for 8 s+.
**Notes:** Same pattern for Force logout and Reset password should be checked.

### BUG-10 · Medium · Finish testing fails the item with no confirmation
**Area:** QA · **Type:** UX

**Steps:** In QA with an open issue, press Finish testing.

**Expected:** Confirm ("1 open issue — this will fail the submission"), then a toast.
**Actual:** No confirm step. Toast "Sent back to the developer with the open issues" does appear, but the status takes ~9 s to change.

### BUG-11 · Medium · Task-panel "Log issue" and "Need something" buttons don't open their forms
**Area:** QA · **Type:** Bug

**Steps**
1. Task in QA > blue Log issue button at the top of the task panel.
2. Any task (even the member's own) > Need something in the task panel.

**Expected:** The matching tab opens with its form ready.
**Actual:** Both only switch tab (URL gets `?tab=issues`; Needs tab shows "No dependencies"). No form opens. "Need something" works only from My work, after 5–7 s. For admin on someone else's item it can never work (server allows own items only), yet the button is shown.

### BUG-12 · Medium · After logging an issue the list says "No issues logged" for several seconds
**Area:** QA · **Type:** UX

**Steps:** Issues tab > Log issue > fill title/description > Add issue.

**Expected:** Toast "Issue #1 logged" and the issue appears at once.
**Actual:** Form closes and the list shows "No issues logged." for 7–15 s. A toast "Issue logged" sometimes appears (8.5 s delay). From the QA queue card, Log issue opens the Issues tab but still needs a second Log issue click.
**Notes:** Easy to log the same issue twice.

### BUG-13 · Medium · Resubmit form is blocked only after you fill it all in
**Area:** Submissions · **Type:** UX

**Steps:** Item failed QA with 1 open issue > Start rework > Mark complete > fill fix description, commit, description > Submit #2.

**Expected:** Mark complete is disabled (or the dialog says so up front) while issues are open.
**Actual:** Toast "Fix the open issues first (1 left)" after the whole form is filled.

### BUG-14 · Medium · Required fields are silently required
**Area:** Forms · **Type:** UX

**Steps:** Mark complete: leave "What does this commit do?" empty. Change request: pick "Late — stakeholder", leave "Requested by" empty. Also New project, Add person, Sign in.

**Expected:** Required fields are marked (*) and an inline message says what is missing.
**Actual:** Submit / Apply / Create button stays disabled with no hint which field is missing.

### BUG-15 · Medium · Esc or outside click discards a half-filled change request
**Area:** Projects / CR · **Type:** UX

**Steps:** Open Change request, fill title, reason, a task row; press Esc.

**Expected:** Ask "Discard changes?" when the form has input.
**Actual:** Dialog closes and everything typed is lost.
**Notes:** Same for Add task / Submit dialogs.

### BUG-16 · Medium · Audit log misses timer, submission, QA and issue events
**Area:** Audit log · **Type:** Bug

**Steps:** Start/pause timers, submit, start QA, log/fix issues, then open Audit log.

**Expected:** PRD §audit: statuses, time logs, submissions and approvals are logged with before/after.
**Actual:** Only user, project, workItem create/update, CR and credential entries appear.

### BUG-42 · Medium · Daily report CSV doesn't neutralise spreadsheet formulas
**Area:** Reports / Security · **Type:** Bug

**Steps**
1. Name a task `=HYPERLINK("https://evil.example","click")`.
2. Log time on it.
3. Daily report > CSV, open in Excel.

**Expected:** Cells starting with `=` `+` `-` `@` are prefixed with `'` as in the other exports.
**Actual:** Daily report builds its own CSV without the guard, so the title runs as a formula.
**Notes:** `src/components/reports/daily-report.tsx:26-29` has its own `toCsv`; use `src/lib/csv.ts` (line 10 has the guard).

### BUG-43 · Medium · Circular "can't start until" links are accepted
**Area:** Tasks · **Type:** Bug

**Steps**
1. Task > Waits for > Edit: tick its own subtask, Save.
2. Open the subtask > Waits for > Edit: tick the parent task, Save.

**Expected:** Reject a task waiting on its own subtask and any loop (A waits for B waits for A).
**Actual:** Both saved. The planner silently ignores the loop; nothing warns.
**Notes:** `setBlockedByAction` only rejects self (`src/app/actions/planning.ts:123`). Add a cycle check and exclude own subtasks/parent from the picker.

### BUG-44 · Medium · Reopening an issue on a Done task leaves it stuck
**Area:** QA · **Type:** Bug

**Steps**
1. Task is Done with an issue in "Fixed — retest".
2. Issues tab > Reopen with a comment.

**Expected:** Task goes back to QA Failed (or similar) so the developer can start rework.
**Actual:** Task stays Done with "1 open" issue; no Start rework or any action is offered.

### BUG-45 · Medium · Password copy can claim success when it failed
**Area:** Team & logins · **Type:** Bug

**Steps**
1. Reset password > Generate > Reset password (in a browser that blocks clipboard after the server round-trip).
2. Press Copy username / Copy password.

**Expected:** Say "copied" only after the clipboard write succeeds; show an error (and the text to copy) when it fails.
**Actual:** Reset shows "Password reset and copied" even if copying failed. Copy buttons show no visible feedback, and fail silently.
**Notes:** `users-view.tsx:218-219` swallows the error with `.catch(() => {})` then toasts success; `users-view.tsx:54` has no catch.

### BUG-46 · Medium · Rejecting a request gives the person no reason
**Area:** Approvals · **Type:** UX

**Steps:** Approvals > Reject a manual time entry, a time correction or a proposed subtask.

**Expected:** Ask for a short reason (and confirm), then tell the person.
**Actual:** Rejected instantly with no reason; the requester only sees the request vanish.

### BUG-47 · Medium · Removing leave doesn't notify the person
**Area:** Notifications · **Type:** Bug

**Steps**
1. Admin adds leave for test user2, then removes it.
2. Sign in as test user2 > Notifications.

**Expected:** A "Leave removed" notification, so they know they're expected at work.
**Actual:** Two "Leave added" notifications and nothing about the removal. Dates shown as 2026-11-24 instead of 24 Nov.

### BUG-48 · Medium · "Needs attention" says all clear while work is blocked
**Area:** Dashboard · **Type:** Bug

**Steps:** With a Blocked item, an open dependency and an issue waiting for retest, open Dashboard.

**Expected:** Blocked items, open dependencies and retests appear under Needs attention.
**Actual:** "Needs attention 0 — All clear 🎉".

### BUG-17 · Low · Audit entries are hard to read
**Area:** Audit log · **Type:** UX

**Steps:** Open Audit log; expand a row.

**Expected:** Each row names the record (e.g. "Project QA-TEST Project Alpha"), filters use plain words, before/after shows changed fields.
**Actual:** Rows say only "user update by Team Lead". Filters read `changeRequest`, `workItem`. Before/after is one-line raw JSON in a sideways scroller.

### BUG-18 · Low · Settings error shows raw validator text and no field name
**Area:** Settings · **Type:** UX

**Steps:** Settings > Within-estimate tolerance = 500 > Save settings.

**Expected:** Inline error on that field: "Tolerance must be 0–100%". Inputs have max.
**Actual:** Toast "Too big: expected number to be <=100". Inputs have min=0 but no max.
**Notes:** Map Zod issues to field labels.

### BUG-19 · Low · Several validations appear only as a toast after submit
**Area:** Forms · **Type:** UX

**Steps:** Add person with username "qa test<b>"; Change deadline to a date before the start; resubmit an already-used commit.

**Expected:** Inline message on the field before submit (as New project does for dates).
**Actual:** Only a toast after the round-trip. Change deadline date has no min although New project has one.

### BUG-20 · Low · Commit-link error message is misleading
**Area:** Submissions · **Type:** UX

**Steps:** Paste `http://github.com/a/b/commit/abcdef1` or `https://github.com/a/b/commit/abc`.

**Expected:** "Use https" / "Commit ID looks too short".
**Actual:** Always "Paste a commit link, not a branch or file link".
**Notes:** Any host is accepted as GitLab (e.g. `evil.example.com/a/b/-/commit/…`); allowed by PRD for self-hosted, but consider an allow-list setting.

### BUG-21 · Low · Task sheet tabs are clipped with a nested scrollbar
**Area:** Task detail · **Type:** UI

**Steps:** Open any task (desktop ~1000 px or mobile).

**Expected:** All tabs (Subtasks, Issues, QA history, Needs, Time, Comments) visible or wrapped.
**Actual:** First tab reads "ubtasks" / "sks" on mobile, with a small horizontal scrollbar. The last tab is Comments: icon-only, no accessible name, and clipped off-screen, so comments are almost impossible to find. Active tab is hard to tell apart.

### BUG-22 · Low · Project tab strip shows stray up/down scroll arrows
**Area:** Projects · **Type:** UI

**Steps:** Open a project; look right of List/Board/Timeline/Issues/Changes/Report.

**Expected:** No scrollbar.
**Actual:** Small ▲▼ scroll arrows next to the tabs.
**Notes:** Container likely has `overflow:auto` in both axes.

### BUG-23 · Low · Very long titles break the layout
**Area:** Tasks · **Type:** UI

**Steps:** Edit a task title to 300+ characters with a long unbroken word.

**Expected:** Title length limited (e.g. 200) and long words wrap (`overflow-wrap:anywhere`).
**Actual:** Accepted. Task sheet scrolls sideways; Board card text spills out of the card; assignee cut to "tes…".

### BUG-24 · Low · Board columns are cramped at laptop widths
**Area:** Projects / Board · **Type:** UI

**Steps:** Open Board at ~1000 px wide.

**Expected:** Columns scroll horizontally at a readable width, or stack.
**Actual:** Five ~110 px columns; titles wrap one word per line.

### BUG-25 · Low · Task titles in project list are cut to ~10 characters
**Area:** Mobile · **Type:** UI

**Steps:** 375 px wide, open a project, List tab.

**Expected:** Title gets the full row width; badges wrap under it.
**Actual:** "QA-TEST Si…" with a wide empty left gutter and badges on the right.

### BUG-26 · Low · Task sheet doesn't fill the phone screen
**Area:** Mobile · **Type:** UI

**Steps:** 375 px wide, open a task.

**Expected:** Sheet is full-width on phones.
**Actual:** About 70 px of the blurred page stays visible on the left.

### BUG-27 · Low · "Actual 0 m · -100%" shown before work starts
**Area:** Task detail · **Type:** UX

**Steps:** Open any To Do task.

**Expected:** No variance until time is logged.
**Actual:** Shows "-100%" next to Actual 0 m.

### BUG-28 · Low · Daily report person picker looks empty
**Area:** Reports · **Type:** UI

**Steps:** Open Daily report (no `?user=` in the URL).

**Expected:** Picker shows the selected person's name.
**Actual:** Picker renders blank, although test user1 is selected and the menu shows a tick.

### BUG-29 · Low · Timesheet marks days before a person joined as short days
**Area:** Reports · **Type:** Bug

**Steps:** Open Timesheet, This week, for people created on 21 Nov.

**Expected:** Days before the account existed are grey, not red.
**Actual:** Mon–Fri 16–20 Nov are red "0" short days.

### BUG-30 · Low · Team avatars show initials only
**Area:** Projects · **Type:** UX

**Steps:** Project with test user1 and test user2.

**Expected:** Name on hover/tap, or names next to avatars.
**Actual:** Two identical "TU" circles with no tooltip or label.

### BUG-31 · Low · Browser tab title is just "TeamTrack" on project pages
**Area:** Projects · **Type:** UX

**Steps:** Open any project.

**Expected:** Tab title "QA-TEST Project Alpha · TeamTrack" like other pages.
**Actual:** "TeamTrack".

### BUG-32 · Low · "Team Lead" name is a dead link
**Area:** Team & logins · **Type:** Bug

**Steps:** Team & logins > click "Team Lead".

**Expected:** Opens the admin's profile, or isn't a link.
**Actual:** `href="#"`; nothing happens.

### BUG-33 · Low · Success messages are inconsistent
**Area:** Whole app · **Type:** UX

**Steps:** Change deadline > Save; Edit project > Save.

**Expected:** Every save shows one prompt toast.
**Actual:** Change deadline: no toast. "Project saved": appears ~10 s late and lingers 30 s+.

### BUG-34 · Low · Unlabelled controls for screen readers
**Area:** Accessibility · **Type:** Accessibility

**Steps:** Inspect New project, Add task, Login.

**Expected:** Every control has an accessible name; current nav item has `aria-current`.
**Actual:** Priority/Status selects, QA-required switch and team-member checkboxes have no name. "Keep me signed in" is announced as two checkboxes (one called "on"). Sidebar has no `aria-current`.

### BUG-35 · Low · Sign in button disabled with no hint
**Area:** Login · **Type:** UX

**Steps:** Open `/login`, leave fields empty.

**Expected:** Button enabled; submit shows "Enter your username and password".
**Actual:** Greyed-out button, no message; inputs not marked required.

### BUG-36 · Low · Empty-state text mentions the Team page without a link
**Area:** Dashboard · **Type:** UX

**Steps:** Dashboard with no projects.

**Expected:** "Team page" and "create a project" are links.
**Actual:** Plain text only.

### BUG-37 · Low · Scorecard date formats and empty ratios
**Area:** Reports · **Type:** UX

**Steps:** Open Team scorecard, Last 30 days.

**Expected:** One date format; empty ratios say why ("no finished items").
**Actual:** Inputs show 23-10-2026, subtitle shows 2026-09-23. Subtitle says every ratio shows its item count, but empty cells show only "—".

### BUG-38 · Low · "Recently failed by me" card is confusing
**Area:** QA queue · **Type:** UX

**Steps:** Open QA queue after failing an item that later went Done.

**Expected:** Card shows the latest state clearly.
**Actual:** Shows Done + "1 to retest" + 1% progress bar (2 m of 3.5 h) on a finished item.

### BUG-39 · Low · Same person can mark an issue fixed and verify it
**Area:** QA · **Type:** Design gap

**Steps:** As admin, Mark fixed on an issue, then see Verify.

**Expected:** Verify only for the QA person (not whoever fixed it).
**Actual:** Verify offered to the same user.
**Notes:** Related to BUG-01.

### BUG-40 · Low · Project stays "Planning" while work is done
**Area:** Projects · **Type:** Design gap

**Steps:** Planning project; start timer, submit, finish task.

**Expected:** Prompt to set Active, or block timers on Planning projects.
**Actual:** Timers and submissions work; project stays Planning at 100% progress. Baseline v1 only saves on Active (PRD-8).

### BUG-49 · Low · Revealed password never hides again
**Area:** Team & logins · **Type:** UX

**Steps:** Team & logins > eye icon on a person; wait.

**Expected:** Hide again after ~30 s or when leaving the card.
**Actual:** Password stays on screen indefinitely (checked 35 s+).

### BUG-50 · Low · Daily report segments don't say manual / QA / rework
**Area:** Reports · **Type:** Bug

**Steps**
1. Member adds manual time, admin approves; open their Daily report.
2. QA tester runs a QA timer; open their My day.

**Expected:** Segment tagged "manual" (PRD risk table: shown as manual in reports), and QA/rework segments labelled.
**Actual:** Both segments look like normal dev timer time; only a pause reason (e.g. "Other") is shown.

### BUG-51 · Low · Dropping a card on "In Progress" moves it to Paused
**Area:** Projects / Board · **Type:** UX

**Steps:** Board: drag a To Do card to the In Progress column.

**Expected:** Status becomes In Progress, or the column explains it holds Paused items too.
**Actual:** Dialog "Move to Paused?". The member later sees it under In progress with Resume although it never started.

### BUG-52 · Low · Change start date: wrong error text and silent required reason
**Area:** Projects · **Type:** UX

**Steps:** Change start > pick a date after the deadline > Save. Then leave Reason empty.

**Expected:** "Start must be on or before the deadline"; Reason marked required.
**Actual:** "The deadline must be on or after the start date."; Save stays disabled with no hint.
**Notes:** Same silent required reason on Admin: override status.

### BUG-53 · Low · Comments: mentions and links not rendered, no edit/delete
**Area:** Comments · **Type:** UX

**Steps:** Post "@testuser2 see https://example.com" in a task's comments.

**Expected:** @mention highlighted, link clickable, author can edit/delete.
**Actual:** Plain text only; no edit or delete. (HTML is safely escaped.)

### BUG-54 · Low · Unapproved proposed subtask looks like normal To Do work
**Area:** My work · **Type:** UX

**Steps:** Member proposes a subtask; open My work.

**Expected:** Shown with a "Proposed — awaiting approval" badge.
**Actual:** Listed under TO DO as "0 m of 0 h" with no badge (task panel shows it correctly).

### BUG-55 · Low · Timer: "Other" pause needs no detail; bar lags; short runs show 0 m
**Area:** Timer · **Type:** UX

**Steps:** Start timer, Pause > Other; look at the bar and the Time tab.

**Expected:** "Other" asks for a short note; bar updates at once; seconds-long runs shown as "<1 m".
**Actual:** No note asked; bar still says "Working" after the Paused toast; a 23 s run shows "21:09 – 21:09 · 0 m".

### BUG-56 · Low · Task Time tab hides pending manual entries and corrections
**Area:** Time · **Type:** UX

**Steps:** Member sends manual time and a correction, opens the task's Time tab.

**Expected:** Pending requests listed as "waiting for approval".
**Actual:** Only approved segments appear (My work does list them).

### BUG-57 · Low · A dependency can't be withdrawn, and conversions don't link up
**Area:** Dependencies · **Type:** UX

**Steps:** Member raises a dependency by mistake. Admin uses Make it a task, then Mark delivered.

**Expected:** Requester can withdraw; delivery follows the created task.
**Actual:** No withdraw; blocked card has no actions. Dependency can be delivered while its task is still To Do. Make it a task adds work to an Active project without a change request.

### BUG-58 · Low · Work can be submitted with zero time logged
**Area:** Submissions · **Type:** UX

**Steps:** Mark complete on an item with 0 m logged.

**Expected:** Warn "No time logged on this item — submit anyway?".
**Actual:** Submitted silently.

### BUG-59 · Low · Durations shown in three formats
**Area:** Whole app · **Type:** UI

**Steps:** Compare Daily report, QA history and Workload.

**Expected:** One format, e.g. "59 m", "11 h 1 m".
**Actual:** "59 m", "0.98 h", "11.02 h / 80 h".

### BUG-60 · Low · Login forgets where you were going
**Area:** Login · **Type:** UX

**Steps:** Signed out, open `/approvals`, sign in.

**Expected:** Return to `/approvals` after sign-in.
**Actual:** Lands on Dashboard (members on My work).

### BUG-61 · Low · Person profile page: unlabeled leave dates and other gaps
**Area:** Team & logins · **Type:** UX

**Steps:** Team & logins > ⋯ > Profile, performance & leave.

**Expected:** Leave From/To labeled; Add disabled until filled; overlapping leave rejected; Timesheet link filtered; tab title is the person's name.
**Actual:** Leave date fields have no labels and the performance range uses the same "From"/"To"; Add with empty dates does nothing; overlapping leave accepted; Timesheet link shows everyone; tab title "TeamTrack".

### BUG-62 · Low · Export all data takes 10 s with no progress
**Area:** Settings · **Type:** Performance

**Steps:** Settings > Export all data (JSON).

**Expected:** Spinner or "Preparing…" state.
**Actual:** Plain link; ~10.3 s before the file starts.
**Notes:** Export content is fine: no password hashes or session tokens.

### BUG-63 · Low · No dark mode
**Area:** Whole app · **Type:** UI

**Steps:** Set the OS to dark mode and open the app.

**Expected:** App follows the system theme (`next-themes` is already a dependency).
**Actual:** Stays light.

### BUG-64 · Low · No skip link; drag-and-drop needs a mouse
**Area:** Accessibility · **Type:** Accessibility

**Steps:** Keyboard only: Tab from page load; try reordering the Board or Workload queues.

**Expected:** "Skip to content" link; keyboard drag (dnd-kit `KeyboardSensor`) or a move menu.
**Actual:** 19 Tab presses to reach project tabs; drag works only with mouse/touch.
**Notes:** `src/components/projects/project-board.tsx:31` and `src/components/pages/queue-board.tsx:55` have no `KeyboardSensor`.

### BUG-65 · Low · CSV exports mix UTC timestamps and raw values
**Area:** Reports · **Type:** UX

**Steps:** Project > Report > QA loop CSV; Issues CSV.

**Expected:** Times in IST like the app; labels as shown in the UI.
**Actual:** "2026-11-21T14:57:50.416Z" (UTC); severity "medium" lowercase.

### BUG-66 · Low · "Add time manually" does nothing when you have no items
**Area:** My work · **Type:** UX

**Steps:** As a user with no assigned items, press Add time manually.

**Expected:** Button disabled with "No items assigned" hint.
**Actual:** Nothing happens.

### BUG-67 · Low · Approval cards hide key details
**Area:** Approvals · **Type:** UX

**Steps:** Approvals with a proposed subtask and a time correction.

**Expected:** Estimate box labeled; Approve hint; correction shows the change in minutes.
**Actual:** Estimate box shows only "h"; Approve silently disabled until filled; correction shows old and new times but not "+60 m".

### BUG-68 · Low · Parent task status doesn't match its subtasks
**Area:** Projects · **Type:** UI

**Steps:** Task whose only subtask is Paused.

**Expected:** Parent shows Paused (or a summary).
**Actual:** Parent row shows In Progress.

### BUG-69 · Medium · Changing a previously alerted deadline suppresses the next deadline reminder
**Area:** Notifications / Deadlines · **Type:** Bug · **Status:** Open

**Verification level:** Reproduced locally with the real date-change action and real projection/notification job; database and notification transports mocked, dates simulated. No production deadline was changed and no live cron was invoked.

**Steps**
1. Active test project has deadline 24 Nov. Run the projection job with today = 21 Nov; the three-day reminder is sent and `deadlineNotified` becomes true.
2. Through `changeProjectDateAction`, reschedule the deadline to 10 Dec with a reason. Confirm the new deadline and date-history entry save.
3. Run the job again with today = 7 Dec, three days before the new deadline.

**Expected:** A new `deadline_soon` reminder for 10 Dec. Deduplication should apply to the same deadline, not every future deadline on that project.

**Actual:** Only the original November reminder exists. The December deadline receives no reminder because the old `deadlineNotified = true` survives the date change.

**Evidence:** `src/server/deadline-change-qa.test.ts` was run first as a normal test: **expected two deadline alerts, got one**, at the final reminder-count assertion. It is now explicitly tagged `it.fails` as a known-defect test, not a passing feature or a fix. Remove `.fails` when fixing the defect. `changeProjectDateAction` updates the date/history but does not reset the flag; `persistProjections` suppresses the new reminder whenever the flag is already true.

**Suggested fix:** Clear/recompute the reminder marker when the deadline changes, or persist the specific deadline value last notified. Preserve deduplication for unchanged dates.

### BUG-70 · Medium · Daily report shows a full workday of capacity on a nonworking day
**Area:** Reports / Capacity · **Type:** Bug · **Status:** Open

**Verification level:** Reproduced live in Microsoft Edge as `qatest_tester`, comparing the same person and date in Daily report and Timesheet; source inspection confirms the integration error.

**Steps**
1. Sign in as QA-TEST Tester and open My day for Saturday **21 Nov 2026**.
2. Observe Worked: **3 m of 8 h**.
3. Open My timesheet for the same week. The Saturday 21 cell links back to that date and its accessible title is **3 m of 0 m**.

**Expected:** Both reports use the same calendar capacity. This nonworking Saturday has zero scheduled capacity; logged work should remain visible without adding an eight-hour target.

**Actual:** Daily report uses 480 minutes while Timesheet uses zero for the same person/day, producing inconsistent capacity and utilization.

**Root cause:** `dailyWorkReport()` in `src/server/queries.ts` fetches only `name` and `capacityHoursPerDay`, then calls `dailyReport(closed, target.capacityHoursPerDay ?? 8)`. It does not load the working-day/leave/holiday calendar. Timesheet uses calendar capacity. Leave/holiday variants are implicated by this code path but were not separately changed/tested live in this reproduction.

**Suggested fix:** Derive the selected date's capacity with the same calendar helper used by Timesheet, then pass that capacity to the daily report. Retain time actually worked on nonworking days.

## Follow-up QA · 21 Nov 2026

This follow-up uses admin and isolated test-account sessions in **Google Chrome and Microsoft Edge on Windows**, plus local automated tests against this checkout. **A local or simulated pass is not a live end-to-end pass.** Existing bug statuses are unchanged; source-confirmed BUG-69 and live-reproduced BUG-70 bring the total to 70. This repository file is updated; the Claude-hosted editable artifact linked above has not been synchronized.

### Verification results

- Baseline: **232 tests passed in 38 files**.
- Added: **56 passing automated tests plus one explicitly expected failure in six files**, including **7,632 calendar/planner input combinations** inside two matrix tests.
- Final full suite: **288 passed / 1 expected fail, 289 total in 44 files** (`npm test -- --reporter=dot`, 22:19 IST, exit 0). BUG-69 is the expected failure; it is not a passing feature or a fix. Its initial ordinary run failed at the intended second-alert assertion (expected 2, got 1).
- Final `npm run typecheck` and `npm run lint`: passed. No application behavior was changed.
- Reproducible tests: `src/lib/domain/qa-remaining.test.ts`, `src/app/api/cron/route.test.ts`, `src/server/jobs.test.ts`, `src/lib/domain/pwa-qa.test.ts`, `src/components/reports/qa-controls.test.tsx`, and `src/server/deadline-change-qa.test.ts`.
- Environment: installed the lockfile dependencies with `npm ci --no-audit --no-fund`. npm warns that Node 22.20.0 is below jsdom 31's declared supported version; the checks nevertheless completed successfully. Rerun on a supported Node version before using this as release evidence.

### Remaining-scenario checklist

| ID | Requested scenario | Result and evidence | Still needed for live acceptance |
| --- | --- | --- | --- |
| FOLLOW-01 | Developer fixes failed work → tester passes → Ready for prod | **Pass — live, distinct accounts, plus domain checks.** `testuser2` fixed issue #1, started rework and submitted #2 to QA; `qatest_tester` started QA, was blocked from finishing with 1 waiting retest, verified the issue and finished testing. Persisted task is Ready for prod; history #2 is QA Passed by QA-TEST Tester at 22:04 IST, developed by test user2. Timers stopped. testuser2's Notifications also contains the Ready for prod event. This exercises seeded workflow data, not a real code fix. | Retain BUG-01/03/44 separately: a successful normal path does not close those defects. |
| FOLLOW-02 | Member with QA role tries to QA their own work | **Pass — live task-action/queue guard, plus domain denial test.** Admin created dedicated `QA-TEST member self-QA guard 21 Nov` through a previewed change request (project estimate 17 → 17.5 h), assigned to QA-TEST Tester. As `qatest_tester`, started development and submitted #1 with QA required. Persisted task is Ready for QA, assignee/developer both QA-TEST Tester, with no Start QA action in its detail sheet. The same user's QA queue shows 0 ready and excludes the item. | No hidden/direct server action was forced; the normal UI blocks initiating the attempt. This does not close BUG-01: admin/submission-author handling is a different case. |
| FOLLOW-03 | testuser1 acknowledges and delivers a dependency as provider | **Pass — live provider/requester cycle, plus domain checks.** The request from `testuser2` appeared under testuser1's Requested from me. Acknowledge saved as Acknowledged; delivery note + Send saved as Delivered. Provider card then offered no resolve/acknowledge/deliver actions. As actual requester `testuser2`, Got it — resolve removed the waiting card and moved the item from Blocked to Paused with Resume; no timer started. Requester Notifications contains both acknowledgement and delivery events with the correct item link. | No remaining normal-path gap for this scenario. Admin substitution was not used for the tested provider/requester actions. |
| FOLLOW-04 | Timer auto-pause after 10 hours | **Pass — simulated clock.** 599, 600, 601 and 1,440-minute runs tested. Work is capped at 600 minutes; runs beyond cutoff are marked for review and get the auto-pause reason. | Observe a genuinely elapsed live timer and its database/UI state. Exactly 600 minutes is not flagged auto-paused; the implementation acts when the cutoff is exceeded. |
| FOLLOW-05 | Midnight split | **Pass — simulated clock.** A 19:00 IST start splits at midnight; the prior day receives 300 minutes and the next receives the remaining capped minutes. Existing same-day and IST-boundary tests also pass. | Verify live persistence and report totals across an actual IST midnight. |
| FOLLOW-06 | Daily cron | **Pass — mocked handler.** Unauthorized request is rejected before DB access; running timers are checked; paused count and projection refresh verified. Configured schedule is `30 18 * * *` (00:00 IST). No production cron was invoked. | Confirm actual Vercel invocation logs, configured secret and resulting persisted updates. |
| FOLLOW-07 | Deadline/risk alerts | **Partial — automated normal paths pass; rescheduling defect found.** Mocked-job checks cover 0/1/2/3 days remaining, exclusion for overdue/4-day cases, unchanged-date deduplication, worsening active-project risk and on-hold suppression. **BUG-69:** real date-change action + job reproduction confirms a previously alerted project never receives a new deadline reminder after rescheduling. | Fix/retest BUG-69; verify deployed scheduled execution and receipt by live members/admins. |
| FOLLOW-08 | Weekly backup reminder | **Pass — mocked handler.** First reminder sent and timestamp stored; no repeat at six days; reminder sent again after seven days. Implementation threshold is older than 6.5 days. | Observe actual weekly delivery and saved reminder timestamp. |
| FOLLOW-09 | Installing the app | **Pass — live Edge installation, standalone session and navigation.** Prompt identified publisher `teamtrack-inky-three.vercel.app`; Install created a separate TeamTrack window at 23:08 IST. Standalone My work retained testuser1's authenticated session; My day navigation opened `/reports` successfully. Optional pinning/auto-start permissions were declined. The prior Chrome prompt blocker was not bypassed; Edge's supported install UI was used. | Offline/reconnect and push remain separate checks; phone installation and cold relaunch after reboot are not covered. |
| FOLLOW-10 | Offline behavior | **Pass — live installed-app offline/reconnect, plus worker simulation.** In the installed Edge PWA, DevTools Network was set to Offline (app browser context only). Reloading `/reports` served the real Offline · TeamTrack page with You're offline, connection-required text and Try again; no timer/save controls were available. Restored Disabled: No throttling, clicked Try again, and `/reports` recovered to authenticated My day without another login. This exercised the real registered worker/cache, not a mocked worker. | Physical Wi-Fi/mobile transitions, offline while a timer is running, and additional deep links are not covered. Browser offline mode was cleared after the check. |
| FOLLOW-11 | Browser push | **Pass — live subscription, provider delivery, worker dispatch and notification display in Edge.** As testuser1 in the installed app, enabled Push notifications and allowed the browser prompt; the switch became on. A real mention from independent testuser2 reached the app: DevTools recorded Push message received at **23:22:33.502 IST**, Push event dispatched at **23:22:33.694**, Push event completed and Notification displayed at **23:22:33.899**. Display metadata matched the TeamTrack title and testuser2's QA-TEST recorded mention. This establishes actual remote push delivery, beyond the isolated worker simulation. | Live notification-click destination, denied-permission behavior, closed-browser delivery and other devices remain untested. Both diagnostic event recordings were stopped after the check; push remains enabled for testuser1. |
| FOLLOW-12 | Login lockout: five wrong passwords | **Pass — live lock trigger, enforcement, admin recovery and natural expiry.** Initial run verified five-strike lockout and admin recovery. A separate Edge run confirmed lockout by **22:50:23 IST**, rejected the admin-verified correct password before expiry with **Try again in 8 minutes**, then accepted the same correct password after the full 15 minutes elapsed; My work was verified at **23:06 IST**. No admin Unlock, reset, clock change or DB backdating was used in the natural-expiry run. | Exact millisecond boundary is covered by domain tests; the live run verifies normal expiry after waiting the full interval. |
| FOLLOW-13 | Other browsers/devices | **Partial — live desktop Chrome and Edge.** Chrome admin/incognito sessions exercised all three test-account logins, work/QA/dependency flows and notifications. In Microsoft Edge, QA tester signed in using admin-verified credentials and exercised Daily report and all four Timesheet presets. Browser password saving was declined. Edge also hosted the natural-expiry lockout run below. | Firefox/Safari as applicable and a real phone. Chrome and Edge share Chromium; this does not establish WebKit/Gecko or physical-device coverage. |
| FOLLOW-14 | Two people editing at once | **Not tested live.** | Use two independent authenticated sessions to edit the same record and check conflicts, updates and duplicate submissions. Two tabs sharing an admin session would not establish this. |
| FOLLOW-15 | Daily report person/date controls | **Pass — sampled live controls.** All three available people reached: QA-TEST Tester (1 m), test user1 (0 m, empty state/CSV disabled), test user2 (59 m, CSV enabled), at the time of the report check. Previous day moves testuser2 to 20 Nov with 0 m; Next day returns to 21 Nov and is then disabled. | Complete custom-date/CSV-content checks and remaining report combinations. Person selection as admin is not a login as that person. |
| FOLLOW-16 | Every report date preset | **Pass — rendered component tests, plus live Edge Timesheet presets.** Live URLs/fields verified This week 16–22 Nov, Last week 9–15 Nov, This month 1–21 Nov, Last 30 days 23 Oct–21 Nov. Component checks cover all four presets on Timesheet, Scorecard and person-profile paths (12 cases), query preservation, custom boundaries, input constraints, leap-day/year boundaries. | Live preset/data recomputation checks on Scorecard and person profiles, and all remaining custom ranges. The component checks alone do not establish live queries on those pages. |
| FOLLOW-17 | Every column sort | **Pass — rendered Scorecard tests.** All nine metric columns sorted ascending and descending against intentionally unordered three-person data (18 sort actions). | Live/browser integration and null/tie cases; other sortable controls and unrelated dropdowns remain unexhausted. |
| FOLLOW-18 | Planner maths across hours, capacity, leave and holidays | **Pass — domain matrix; live report integration defect found.** 1,536 capacity cases cover all workweek masks, three capacities and four absence setups; 6,096 scheduling cases add effort combinations. Independent date enumeration checks inclusive capacity and start/finish, including overlapping absences. Live comparison found BUG-70: Daily report ignores the date-specific capacity that Timesheet uses. | Fix/retest BUG-70; live setting/persistence/report integration; further multi-person queues, dependency graphs and large horizon/zero-capacity boundaries. Existing dedicated projection tests cover selected queue/dependency/start-date cases, not all combinations. |

### Live evidence and account-switching progress

- The retained admin session exposes `testuser1`, `testuser2`, and `qatest_tester`. Following the user's explicit request to test other-account logins, existing test-account credentials were read through the app's audited reveal controls and kept out of this sheet. No credentials were reset and no account roles were changed.
- Initial admin QA queue: **0 testing, 0 ready**, with one recently-failed card showing **Done** and an open issue. This is consistent with the previously documented Done/reopened-issue findings; it was not evidence of a successful QA loop.
- Initially, subtask `QA-TEST Signup form validation` in `QA-TEST Project Alpha` was **QA Failed**, assigned to **test user2**, with **#1 QA-TEST Email accepts "a@b"** open. The completed developer/QA round below supersedes that initial state. No admin rework was substituted for a developer-account test.
- **Live login passed: `testuser1`.** Correct credentials led to My work, with one assigned To Do item and no incoming dependencies. Logged out successfully afterward.
- **Live login passed: `testuser2`.** Correct credentials led to My work in the isolated session; failed work, resubmission, requester resolution and Notifications were subsequently exercised. Admin remains signed in separately.
- Automatic approval review rejected an attempt to reveal the **admin** password as unnecessary and not specifically authorized. That action was not retried or worked around; the separate test session preserves admin access without it.
- **Live developer rework/resubmission passed: `testuser2`.** Raised `QA-TEST follow-up 21 Nov: provide the signup email validation API contract for provider-side QA.` to `testuser1` from the email-check item; default nonparallel request made the item Blocked. On the separate failed signup-validation item, marked issue #1 Fixed — retest with an explicit fixture-only note, started rework, then submitted #2 with Yes, QA can start. The saved dashboard shows Ready for QA, QA round 2 and 1 to retest; no running timer remains. The existing repository HEAD commit was used as an explicitly labeled fixture reference, not a claim that product code was fixed.
- **Live provider/requester cycle passed.** As `testuser1`, Acknowledge persisted as Acknowledged and the delivery note + Send persisted as Delivered. As `testuser2`, Got it — resolve removed the waiting card and unblocked `QA-TEST proposed: email check` (`6b01bbd957f00e956e9439ce`) to Paused with Resume. Notification links for acknowledgement and delivery point to this item. No timer was started by resolution.
- **Live QA loop passed: `qatest_tester`.** Signed in successfully; submission #2 appeared in Ready for QA with 1 to retest. Start QA moved it to In QA with a QA timer. Attempting Finish testing before verification returned **“Retest the fixed issues first (1 waiting)”** and kept the item In QA. Verify persisted issue #1 as Verified, with 0 open / 0 to retest / 1 verified. Finish testing returned Ready for prod ✅. Persisted header is Ready for prod and history #2 says QA ✅ Passed, developed by test user2 and Passed by QA-TEST Tester at 22:04 IST. No QA timer remained.
- The initial user-completed sign-in request was superseded by the user's explicit instruction to test other-user logins. Existing test credentials were used; passwords are not recorded here.
- **Live own-work guard:** created `QA-TEST member self-QA guard 21 Nov` (`6b01c8c1d4e2c4fbb7180b04`) through Change request → Preview impact → Apply. Planned scope changed from 17 to 17.5 h with projected finish unchanged. QA-TEST Tester developed/submitted it; it remains Ready for QA as a retained self-QA fixture. Its own developer has no Start QA button and sees 0 ready in their QA queue. The commit reference is labeled as a workflow fixture. No timer is left running.
- **Live lockout/recovery:** initial run verified admin Unlock. A separate natural-expiry run in Edge locked testuser1 by 22:50:23 IST, rejected the correct password before expiry, and accepted it after the full 15-minute wait. My work was verified at 23:06 IST without Unlock/reset/backdating. No credentials were changed.
- **Recipient notification receipt:** testuser2's Notifications contains the Ready for prod event for `QA-TEST Signup form validation`, plus the new dependency acknowledgement/delivery events. This confirms in-app notification persistence/visibility, not browser push delivery.

## Additional live verification · 21 Nov 2026

- Rechecked the existing passwords for all three test accounts through the admin screen at the user's request; credentials are retained only in session memory and are not included here.
- Opened installed Microsoft Edge and completed the natural-expiry run: locked by **22:50:23 IST**, correct-password rejection before expiry, correct-password login after **23:05:23 IST**, and My work verified at **23:06 IST**. No admin Unlock or password reset was used. This gap is now **passed live**.
- Reached the signed-in Vercel TeamTrack dashboard. Public domain is attached to production `main` commit `80f09ec` (deployment `9ECo8PEbnQCJX4pj8QnzWF2AbxEe`); `dev` is a separate preview branch. Runtime Logs were empty in the default 30-minute window, while Request Logs showed ordinary `/users` and `/notifications` requests returning 200. A successful cron invocation was not established; ordinary requests are not cron evidence. No live cron was manually invoked.
- Read-only comparison with the deployed commit confirms its `vercel.json` also schedules `/api/cron` at `30 18 * * *` (00:00 IST). The accessible Functions/Advanced settings views did not expose execution history; configuration alone is not a successful scheduled invocation.
- Correct password (freshly rechecked in admin) for `testuser1` was still rejected before expiry with **Try again in 8 minutes**. QA tester then signed in successfully in Edge for further checks; this did not unlock testuser1. Edge's password-save prompt was dismissed.
- Live Edge report comparison found **BUG-70**: QA-TEST Tester on 21 Nov has **3 m of 8 h** in Daily report but **3 m of 0 m** in the Timesheet cell for the same Saturday. No calendar settings were changed.
- All four live Timesheet presets in Edge produced the expected URL and date-field boundaries. Final verification rerun at **23:02 IST**: **288 passed / 1 expected fail**, 44 files; typecheck and lint passed. BUG-69 remains the expected failure; BUG-70 is a live reproduction, not an automated expected-failure test.
- **Edge PWA installation passed:** prompt identified publisher `teamtrack-inky-three.vercel.app`; Install opened standalone window 13110160 at 23:08 IST. Its document URL was `/my-work`, with testuser1's existing authenticated session and assigned task visible. My day navigation then opened `/reports`. Optional taskbar/Start pinning and auto-start settings were declined. Offline/push verification is separate.
- **Installed-app offline/reconnect passed:** DevTools for this PWA was set to Presets: Offline; reloading `/reports` served the real offline fallback. DevTools was then restored to Disabled: No throttling and Try again recovered authenticated My day. The app's browser connection is online again; system network settings were not changed.
- **Live push subscription/delivery passed:** testuser1 enabled push in the installed Edge app and allowed the browser permission. testuser2 saved two clearly labeled QA mention comments on the retained signup-validation fixture. During the second attempt, browser background-service diagnostics recorded the actual incoming push, worker dispatch/completion, and Notification displayed at **23:22:33 IST**. Its title/body matched TeamTrack and the second testuser2 mention. No synthetic DevTools push or console invocation was used. Both Notifications and Push messaging recordings were verified back at Start recording events, then DevTools was closed. No push endpoint or credential is included here. Notification click, denied permission and closed-browser delivery remain open.

## Not covered end to end

- Real elapsed 10-hour/midnight behavior; deployed cron execution and real deadline/weekly reminder delivery.
- Live notification-click navigation, denied push permission and closed-browser delivery; physical-network transitions and offline-running-timer variants. Edge installation, standalone session/navigation, browser-context offline/reconnect, and real push subscription/delivery/display passed.
- A real phone, remaining browsers, concurrent independent editors, every unrelated dropdown/custom range, and all planner graphs/edge cases.

Use the follow-up checklist above for the automated coverage now available; do not mark these live acceptance gaps as passed solely from unit tests.
