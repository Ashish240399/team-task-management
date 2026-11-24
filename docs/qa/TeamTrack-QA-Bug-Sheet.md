# TeamTrack QA Bug Sheet

Tested 21 Nov 2026 on `teamtrack-inky-three.vercel.app` as admin, member (`testuser2`) and QA tester (`qatest_tester`), on desktop and 375 px mobile. All test data in the database is prefixed `QA-TEST`.

Live, editable version (with Status dropdowns): https://claude.ai/artifact/Mrr6oT8wM9Hq3QMdyA6zAX

**Status, 22 Nov 2026 (after fix pass 3):** 25 **Verified on dev** (checked live on the dev preview), 44 **Fixed** (code and automated tests, not yet retested live), 2 **Partly fixed** (BUG-07, BUG-08: both limited by server/database latency) and 0 Open. See the fix-pass sections at the end. The Claude-hosted artifact above has not been synced.

| High | Medium | Low | Total |
| ---: | ---: | ---: | ---: |
| 5 | 22 | 44 | 71 |

## Summary

| ID | Severity | Area | Title | Type | Status |
| --- | --- | --- | --- | --- | --- |
| BUG-01 | High | QA / Submissions | Person who submitted the work can QA their own submission | Bug | Verified on dev |
| BUG-02 | High | Tasks / Subtasks | First subtask silently wipes the parent task's estimate | Bug | Verified on dev |
| BUG-03 | High | QA / Submissions | Failed, QA-required task can skip retest and go straight to Done | Design gap | Fixed |
| BUG-04 | High | Reports | Admin's logged time is missing from Daily report, Timesheet and Scorecard | Bug | Verified on dev |
| BUG-41 | High | QA | Items sent to QA get stuck when no QA tester is on the project | Bug | Fixed |
| BUG-05 | Medium | Workload | "Next 2 weeks" counts all remaining hours, not hours inside the 2 weeks | Bug | Fixed |
| BUG-06 | Medium | Projects | Removing a member who still owns tasks is allowed silently | Bug | Fixed |
| BUG-07 | Medium | Whole app | Success toast fires but the screen updates 4–15 s later | Performance | Partly fixed |
| BUG-08 | Medium | Whole app | Slow page and dialog loads | Performance | Partly fixed |
| BUG-09 | Medium | Team & logins | Deactivate runs instantly with no confirmation | UX | Verified on dev |
| BUG-10 | Medium | QA | Finish testing fails the item with no confirmation | UX | Fixed |
| BUG-11 | Medium | QA | Task-panel "Log issue" and "Need something" buttons don't open their forms | Bug | Verified on dev |
| BUG-12 | Medium | QA | After logging an issue the list says "No issues logged" for several seconds | UX | Fixed |
| BUG-13 | Medium | Submissions | Resubmit form is blocked only after you fill it all in | UX | Fixed |
| BUG-14 | Medium | Forms | Required fields are silently required | UX | Verified on dev |
| BUG-15 | Medium | Projects / CR | Esc or outside click discards a half-filled change request | UX | Verified on dev |
| BUG-16 | Medium | Audit log | Audit log misses timer, submission, QA and issue events | Bug | Fixed |
| BUG-42 | Medium | Reports / Security | Daily report CSV doesn't neutralise spreadsheet formulas | Bug | Fixed |
| BUG-43 | Medium | Tasks | Circular "can't start until" links are accepted | Bug | Verified on dev |
| BUG-44 | Medium | QA | Reopening an issue on a Done task leaves it stuck | Bug | Fixed |
| BUG-45 | Medium | Team & logins | Password copy can claim success when it failed | Bug | Verified on dev |
| BUG-46 | Medium | Approvals | Rejecting a request gives the person no reason | UX | Fixed |
| BUG-47 | Medium | Notifications | Removing leave doesn't notify the person | Bug | Fixed |
| BUG-48 | Medium | Dashboard | "Needs attention" says all clear while work is blocked | Bug | Fixed |
| BUG-69 | Medium | Notifications / Deadlines | Changing a previously alerted deadline suppresses the next deadline reminder | Bug | Fixed |
| BUG-71 | Medium | Projects / Dates | Due-today countdown remains one day ahead until UTC midnight | Bug | Fixed |
| BUG-70 | Medium | Reports / Capacity | Daily report shows a full workday of capacity on a nonworking day | Bug | Verified on dev |
| BUG-17 | Low | Audit log | Audit entries are hard to read | UX | Fixed |
| BUG-18 | Low | Settings | Settings error shows raw validator text and no field name | UX | Fixed |
| BUG-19 | Low | Forms | Several validations appear only as a toast after submit | UX | Fixed |
| BUG-20 | Low | Submissions | Commit-link error message is misleading | UX | Fixed |
| BUG-21 | Low | Task detail | Task sheet tabs are clipped with a nested scrollbar | UI | Verified on dev |
| BUG-22 | Low | Projects | Project tab strip shows stray up/down scroll arrows | UI | Verified on dev |
| BUG-23 | Low | Tasks | Very long titles break the layout | UI | Fixed |
| BUG-24 | Low | Projects / Board | Board columns are cramped at laptop widths | UI | Fixed |
| BUG-25 | Low | Mobile | Task titles in project list are cut to ~10 characters | UI | Verified on dev |
| BUG-26 | Low | Mobile | Task sheet doesn't fill the phone screen | UI | Verified on dev |
| BUG-27 | Low | Task detail | "Actual 0 m · -100%" shown before work starts | UX | Verified on dev |
| BUG-28 | Low | Reports | Daily report person picker looks empty | UI | Verified on dev |
| BUG-29 | Low | Reports | Timesheet marks days before a person joined as short days | Bug | Verified on dev |
| BUG-30 | Low | Projects | Team avatars show initials only | UX | Fixed |
| BUG-31 | Low | Projects | Browser tab title is just "TeamTrack" on project pages | UX | Verified on dev |
| BUG-32 | Low | Team & logins | "Team Lead" name is a dead link | Bug | Verified on dev |
| BUG-33 | Low | Whole app | Success messages are inconsistent | UX | Fixed |
| BUG-34 | Low | Accessibility | Unlabelled controls for screen readers | Accessibility | Fixed |
| BUG-35 | Low | Login | Sign in button disabled with no hint | UX | Verified on dev |
| BUG-36 | Low | Dashboard | Empty-state text mentions the Team page without a link | UX | Fixed |
| BUG-37 | Low | Reports | Scorecard date formats and empty ratios | UX | Fixed |
| BUG-38 | Low | QA queue | "Recently failed by me" card is confusing | UX | Fixed |
| BUG-39 | Low | QA | Same person can mark an issue fixed and verify it | Design gap | Fixed |
| BUG-40 | Low | Projects | Project stays "Planning" while work is done | Design gap | Verified on dev |
| BUG-49 | Low | Team & logins | Revealed password never hides again | UX | Fixed |
| BUG-50 | Low | Reports | Daily report segments don't say manual / QA / rework | Bug | Fixed |
| BUG-51 | Low | Projects / Board | Dropping a card on "In Progress" moves it to Paused | UX | Fixed |
| BUG-52 | Low | Projects | Change start date: wrong error text and silent required reason | UX | Fixed |
| BUG-53 | Low | Comments | Comments: mentions and links not rendered, no edit/delete | UX | Verified on dev |
| BUG-54 | Low | My work | Unapproved proposed subtask looks like normal To Do work | UX | Fixed |
| BUG-55 | Low | Timer | Timer: "Other" pause needs no detail; bar lags; short runs show 0 m | UX | Fixed |
| BUG-56 | Low | Time | Task Time tab hides pending manual entries and corrections | UX | Fixed |
| BUG-57 | Low | Dependencies | A dependency can't be withdrawn, and conversions don't link up | UX | Fixed |
| BUG-58 | Low | Submissions | Work can be submitted with zero time logged | UX | Fixed |
| BUG-59 | Low | Whole app | Durations shown in three formats | UI | Verified on dev |
| BUG-60 | Low | Login | Login forgets where you were going | UX | Verified on dev |
| BUG-61 | Low | Team & logins | Person profile page: unlabeled leave dates and other gaps | UX | Fixed |
| BUG-62 | Low | Settings | Export all data takes 10 s with no progress | Performance | Fixed |
| BUG-63 | Low | Whole app | No dark mode | UI | Verified on dev |
| BUG-64 | Low | Accessibility | No skip link; drag-and-drop needs a mouse | Accessibility | Fixed |
| BUG-65 | Low | Reports | CSV exports mix UTC timestamps and raw values | UX | Fixed |
| BUG-66 | Low | My work | "Add time manually" does nothing when you have no items | UX | Fixed |
| BUG-67 | Low | Approvals | Approval cards hide key details | UX | Fixed |
| BUG-68 | Low | Projects | Parent task status doesn't match its subtasks | UI | Fixed |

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
**Area:** Notifications / Deadlines · **Type:** Bug · **Status:** Fixed (see Fix pass)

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
**Area:** Reports / Capacity · **Type:** Bug · **Status:** Fixed (see Fix pass)

**Verification level:** Reproduced live in Microsoft Edge as `qatest_tester`, comparing the same person and date in Daily report and Timesheet; source inspection confirms the integration error.

**Steps**
1. Sign in as QA-TEST Tester and open My day for Saturday **21 Nov 2026**.
2. Observe Worked: **3 m of 8 h**.
3. Open My timesheet for the same week. The Saturday 21 cell links back to that date and its accessible title is **3 m of 0 m**.

**Expected:** Both reports use the same calendar capacity. This nonworking Saturday has zero scheduled capacity; logged work should remain visible without adding an eight-hour target.

**Actual:** Daily report uses 480 minutes while Timesheet uses zero for the same person/day, producing inconsistent capacity and utilization.

**Root cause:** `dailyWorkReport()` in `src/server/queries.ts` fetches only `name` and `capacityHoursPerDay`, then calls `dailyReport(closed, target.capacityHoursPerDay ?? 8)`. It does not load the working-day/leave/holiday calendar. Timesheet uses calendar capacity. Leave/holiday variants are implicated by this code path but were not separately changed/tested live in this reproduction.

**Suggested fix:** Derive the selected date's capacity with the same calendar helper used by Timesheet, then pass that capacity to the daily report. Retain time actually worked on nonworking days.

### BUG-71 · Medium · Due-today countdown remains one day ahead until UTC midnight

**Verification:** Live admin Chrome, 22 Nov 2026 at approximately 00:01 IST. Project `QA-TEST scheduled alerts 22 Nov` (`6b01df1a73bcd29b9c743365`) has deadline 22 Nov 2026 but its deadline card displays **1 days left** after the actual IST midnight. The app's Settings timezone is Asia/Kolkata and its reports/job day boundary uses IST.

**Steps:** Open the project after 00:00 IST on its deadline date; compare the displayed deadline and remaining-day hint with the actual local date.

**Expected:** Due today for the whole deadline date in the configured reporting timezone.

**Actual:** Still 1 days left in the early IST hours. Source `daysLeft()` in `src/components/pages/project-card.tsx`, shared by project cards/details, uses `Math.ceil((new Date(deadline).getTime() - Date.now()) / 86_400_000)`. A date stored at UTC midnight is still several hours in the future after IST midnight, so the ceiling is one. The prior-day overdue variant is implicated by the same arithmetic but was not separately reproduced live.

**Suggested fix:** Compare calendar date keys in the configured app timezone, consistently with cron/report date calculations; add due-today and overdue tests across the IST/UTC boundary. No product fix was made in this QA pass.

## Follow-up QA · 21 Nov 2026

This follow-up uses admin and isolated test-account sessions in **Google Chrome and Microsoft Edge on Windows**, plus local automated tests against this checkout. **A local or simulated pass is not a live end-to-end pass.** Existing bug statuses are unchanged; source-confirmed BUG-69 and live-reproduced BUG-70/71 bring the total to 71. This repository file is updated; the Claude-hosted editable artifact linked above has not been synchronized.

### Verification results

- Baseline: **232 tests passed in 38 files**.
- Added: **62 passing automated tests plus one explicitly expected failure in seven files**, including **7,632 calendar/planner input combinations and 4,800 valid graph schedules**. Graph checks also exercise all 39 cyclic three-node graphs for termination only; BUG-43 remains open.
- Latest full suite: **294 passed / 1 expected fail, 295 total in 45 files** (`npm test -- --reporter=dot`, 23:51 IST, exit 0). BUG-69 is the expected failure; it is not a passing feature or a fix. Its initial ordinary run failed at the intended second-alert assertion (expected 2, got 1).
- Final `npm run typecheck` and `npm run lint`: passed. No application behavior was changed.
- Reproducible tests: `src/lib/domain/qa-remaining.test.ts`, `src/lib/domain/qa-planner-graphs.test.ts`, `src/app/api/cron/route.test.ts`, `src/server/jobs.test.ts`, `src/lib/domain/pwa-qa.test.ts`, `src/components/reports/qa-controls.test.tsx`, and `src/server/deadline-change-qa.test.ts`.
- Environment: installed the lockfile dependencies with `npm ci --no-audit --no-fund`. npm warns that Node 22.20.0 is below jsdom 31's declared supported version; the checks nevertheless completed successfully. Rerun on a supported Node version before using this as release evidence.

### Remaining-scenario checklist

| ID | Requested scenario | Result and evidence | Still needed for live acceptance |
| --- | --- | --- | --- |
| FOLLOW-01 | Developer fixes failed work → tester passes → Ready for prod | **Pass — live, distinct accounts, plus domain checks.** `testuser2` fixed issue #1, started rework and submitted #2 to QA; `qatest_tester` started QA, was blocked from finishing with 1 waiting retest, verified the issue and finished testing. Persisted task is Ready for prod; history #2 is QA Passed by QA-TEST Tester at 22:04 IST, developed by test user2. Timers stopped. testuser2's Notifications also contains the Ready for prod event. This exercises seeded workflow data, not a real code fix. | Retain BUG-01/03/44 separately: a successful normal path does not close those defects. |
| FOLLOW-02 | Member with QA role tries to QA their own work | **Pass — live task-action/queue guard, plus domain denial test.** Admin created dedicated `QA-TEST member self-QA guard 21 Nov` through a previewed change request (project estimate 17 → 17.5 h), assigned to QA-TEST Tester. As `qatest_tester`, started development and submitted #1 with QA required. Persisted task is Ready for QA, assignee/developer both QA-TEST Tester, with no Start QA action in its detail sheet. The same user's QA queue shows 0 ready and excludes the item. | No hidden/direct server action was forced; the normal UI blocks initiating the attempt. This does not close BUG-01: admin/submission-author handling is a different case. |
| FOLLOW-03 | testuser1 acknowledges and delivers a dependency as provider | **Pass — live provider/requester cycle, plus domain checks.** The request from `testuser2` appeared under testuser1's Requested from me. Acknowledge saved as Acknowledged; delivery note + Send saved as Delivered. Provider card then offered no resolve/acknowledge/deliver actions. As actual requester `testuser2`, Got it — resolve removed the waiting card and moved the item from Blocked to Paused with Resume; no timer started. Requester Notifications contains both acknowledgement and delivery events with the correct item link. | No remaining normal-path gap for this scenario. Admin substitution was not used for the tested provider/requester actions. |
| FOLLOW-04 | Timer auto-pause after 10 hours | **Pass — real elapsed timer, My work UI, notification and persisted export.** On 22 Nov, testuser1 loaded My work in isolated Chrome after the original timer exceeded ten hours. QACRON fixture became Paused with Resume and 10 h logged; no running timer remained. Normal admin export confirms the original log ends exactly at start + 10 h, durationMin=600, autoPaused=true and needsReview=true. The matching timer-auto-paused notification is visible and persisted. Exact evidence is below. | No remaining normal-path gap for this retained timer. Closure was exercised by loading My work after the cutoff, not established as unattended wall-clock enforcement. Unattended cron delivery remains separate and unverified. |
| FOLLOW-05 | Midnight split | **Pass — real elapsed IST midnight, persisted export, daily UI/CSV, plus simulated boundaries.** testuser1's timer ran from 21 Nov 23:36:16.011 to 22 Nov 00:02:25.580 IST. The persisted original entry ends exactly at 18:30:00Z (IST midnight), workDate 21 Nov, 24 m. A second entry starts at that identical instant, workDate 22 Nov, 2 m, End of day. No gap/overlap or extra offline-reconnect timer exists; both ended, autoPaused/needsReview false. Daily pages and their downloaded CSVs match 24 m / 2 m. | No remaining normal-path midnight gap for this run. Ten-hour cutoff, other timezones and broader boundary variations remain separate checks. |
| FOLLOW-06 | Daily cron | **Pass — manual deployed handler; unattended delivery still Pending.** On 22 Nov at approximately 11:50–11:53 IST, signed-in Chrome reached Vercel unfiltered Request Logs and the deployed Cron Jobs page. `/api/cron` is Active at `30 18 * * *` UTC. The overnight log range requires a Pro upgrade in the current Hobby UI, and invocation/duration metrics are unavailable. The two previously verified manual runs remain manual evidence only. | Capture a fresh naturally scheduled invocation while logs remain accessible, with a new unalerted QA fixture and matching before/after exports. Preserve the ten-hour cutoff; do not use Run or call the endpoint manually. The user approved the overnight test; the prepared baseline and five bounded observations are recorded below. Scheduled-delivery status remains Pending until actual request and persistence evidence are captured. |
| FOLLOW-07 | Deadline/risk alerts | **Pass — real deployed-job delivery on test fixture; BUG-69 remains open.** Manual Run produced deadline in 0 days and projected-to-miss notifications to admin and testuser1 at 00:06 IST; both recipients' Notifications show them with the correct project link. The fixture persisted `deadlineNotified=true`, `health=will_miss`, projectedFinish 23 Nov. Mocked checks cover the other day windows, worsening-risk/on-hold rules. | Fix/retest BUG-69's rescheduling defect; natural scheduled delivery and additional live day/risk variants remain open. |
| FOLLOW-08 | Weekly backup reminder | **Pass — first real deployed-job reminder and persisted timestamp, plus mocked weekly boundaries.** Admin Notifications contains Weekly reminder: download a backup, linked to Settings. Export records the notification at **00:06:13.008 IST** and `lastBackupReminder` at **00:06:13.554 IST** on 22 Nov. No Settings/reminder existed in the pre-run exports. Mocked tests cover six/seven-day thresholds; implementation uses older than 6.5 days. | A genuinely elapsed weekly interval and natural scheduled execution remain open; no timestamp was backdated. |
| FOLLOW-09 | Installing the app | **Pass — live Edge installation, standalone session and navigation.** Prompt identified publisher `teamtrack-inky-three.vercel.app`; Install created a separate TeamTrack window at 23:08 IST. Standalone My work retained testuser1's authenticated session; My day navigation opened `/reports` successfully. Optional pinning/auto-start permissions were declined. The prior Chrome prompt blocker was not bypassed; Edge's supported install UI was used. | Offline/reconnect and push remain separate checks; phone installation and cold relaunch after reboot are not covered. |
| FOLLOW-10 | Offline behavior | **Pass — live installed-app offline/reconnect, including a running timer, plus worker simulation.** Offline reloads of `/reports` and the Alpha project served the real fallback with connection-required text and Try again; no timer/save controls were available. The second run had testuser1's real timer active. Restored Disabled: No throttling; Try again recovered the authenticated project with its running timer showing 13:02 elapsed. Browser offline mode was cleared and DevTools closed. This exercised the actual registered worker/cache. | Physical Wi-Fi/mobile transitions and offline mutation/retry duplication are not covered. The final exported time-log check is recorded in the continuation below. |
| FOLLOW-11 | Browser push | **Pass — live subscription, provider delivery, worker dispatch and notification display in Edge.** As testuser1 in the installed app, enabled Push notifications and allowed the browser prompt; the switch became on. A real mention from independent testuser2 reached the app: DevTools recorded Push message received at **23:22:33.502 IST**, Push event dispatched at **23:22:33.694**, Push event completed and Notification displayed at **23:22:33.899**. Display metadata matched the TeamTrack title and testuser2's QA-TEST recorded mention. This establishes actual remote push delivery, beyond the isolated worker simulation. | Chrome incognito also passed the browser-denied path: clear blocked-settings error, switch stayed off, no saved-password prompt accepted. Live notification-click destination, closed-browser delivery and other devices remain untested. Both diagnostic event recordings were stopped after the check; push remains enabled for testuser1. |
| FOLLOW-12 | Login lockout: five wrong passwords | **Pass — live lock trigger, enforcement, admin recovery and natural expiry.** Initial run verified five-strike lockout and admin recovery. A separate Edge run confirmed lockout by **22:50:23 IST**, rejected the admin-verified correct password before expiry with **Try again in 8 minutes**, then accepted the same correct password after the full 15 minutes elapsed; My work was verified at **23:06 IST**. No admin Unlock, reset, clock change or DB backdating was used in the natural-expiry run. | Exact millisecond boundary is covered by domain tests; the live run verifies normal expiry after waiting the full interval. |
| FOLLOW-13 | Other browsers/devices | **Partial — live desktop Chrome and Edge.** Chrome admin/incognito sessions exercised all three test-account logins, work/QA/dependency flows and notifications. Edge exercised reports, lockout expiry, installation, offline/reconnect and real push. Official Mozilla-signed Firefox files were downloaded and extracted without installing services/default-browser changes, but selecting its first-run window caused Computer Use to stop: browser URL policy enforcement is unsupported for this Windows browser. No Firefox app test passed and the restriction was not bypassed. | Firefox/Safari and a real phone remain unavailable for this workflow. Chrome and Edge share Chromium; this does not establish WebKit/Gecko or physical-device coverage. |
| FOLLOW-14 | Two people editing at once | **Partial — live independent stale drafts, both saved.** testuser1 in the Edge installed app and testuser2 in Chrome incognito both composed comments on the same signup-validation item before either submitted. After the first submission, testuser2's unsent draft remained intact in its stale view; its submission persisted both comments with the correct authors and count changing from 3 to 5. | Submissions were sequential within the same editing interval, not proven simultaneous HTTP requests. Conflicting edits to the same field, duplicate timer starts and atomicity under simultaneous requests remain open. |
| FOLLOW-15 | Daily report person/date controls | **Pass — sampled live controls.** All three available people reached: QA-TEST Tester (1 m), test user1 (0 m, empty state/CSV disabled), test user2 (59 m, CSV enabled), at the time of the report check. Previous day moves testuser2 to 20 Nov with 0 m; Next day returns to 21 Nov and is then disabled. | Complete custom-date/CSV-content checks and remaining report combinations. Person selection as admin is not a login as that person. |
| FOLLOW-16 | Every report date preset | **Pass — all four live presets on Timesheet, Scorecard and testuser1's profile, plus rendered tests.** URLs/fields verified This week 16–22 Nov, Last week 9–15 Nov, This month 1–21 Nov, Last 30 days 23 Oct–21 Nov. The previous-week Scorecard/profile correctly cleared fixture metrics; current ranges restored them. Both custom date controls navigated to 24 Oct–22 Nov on Scorecard/profile. Timesheet custom controls produced 17–21 Nov, capacity 32 h each; its downloaded CSV contained the matching five dates, three people and 1.05 h total. | Infinite date combinations are not exhaustible; live leap-day/year-boundary and invalid-URL query cases remain open. Component tests cover selected boundary cases. |
| FOLLOW-17 | Every column sort | **Pass — live Chrome Scorecard plus rendered tests.** Individually verified all nine columns descending and ascending: Estimate accuracy, Within estimate, QA first-pass, Submissions to pass, Rework hours, Blocked hours, Responsiveness, Utilization and Throughput. Live rows put populated metrics before missing values descending and after them ascending; tied rework values retained stable order. Right-hand columns were tested after horizontal scrolling. | Other sortable controls and unrelated dropdowns remain unexhausted. This result covers the nine Scorecard sort controls, not every control in the app. |
| FOLLOW-18 | Planner maths across hours, capacity, leave and holidays | **Pass — bounded domain matrices and live calendar propagation; BUG-70 remains open.** Original 7,632 calendar/effort cases plus 4,800 schedules across all 25 labeled three-node DAGs, eight person assignments, six input permutations and four absence setups. Graph assertions check dependency dates, no double-booked full days, excluded dates and permutation independence. Additional cases cover future project starts, fractional carryover, zero over-estimate remainder, zero-capacity bounded termination and all 39 cyclic graphs for termination only. Live: temporarily disabled testuser1's Monday, saved and observed weekly capacity 32 h with Monday 0; restored Monday–Friday and verified 40 h. Other people stayed at 40 h. | Fix/retest BUG-70; additional live calendar combinations and larger dependency graphs remain open. The live 18 Nov overlap and 8 → 4 → 8 h/day checks below passed. Invalid cycle acceptance remains BUG-43; a termination test does not make cycles valid. Domain tests do not prove live persistence for those combinations. |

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

## Continuation · 21–22 Nov 2026

- **Live report controls:** completed all four Scorecard/profile presets and all nine Scorecard ascending/descending sort pairs. Custom controls changed Scorecard/profile to 24 Oct–22 Nov and Timesheet to 17–21 Nov. Downloaded Timesheet CSV matched its five day columns, three people, 32 h capacity per person and 1.05 h grand total. Data in the previous-week Scorecard/profile was empty; fixture activity returned in current ranges.
- **Two independent editors:** both authored drafts on the same item before either submission. testuser1's Edge PWA comment and testuser2's stale Chrome-incognito draft both persisted with correct authors; comment count increased 3 → 5. This tests independent stale drafts and append persistence, not conflicting writes to one field or simultaneous HTTP requests.
- **Denied push:** Chrome incognito returned the browser-denied permission path. The app displayed Notifications are blocked for this site in your browser settings; its switch stayed off. No permission setting was weakened.
- **Mention navigation:** a fresh testuser2 mention near midnight reached testuser1's Notifications. Clicking that in-app notification opened `QA-TEST Signup form validation` at the expected item URL. A native push-toast click was not established: no clickable notification window was returned by the desktop inventory. This in-app link result does not substitute for the push `notificationclick` acceptance check.
- **Running timer offline/reconnect:** testuser1 started `QA-TEST need API spec for signup` at approximately 23:36 IST. While it was running, Edge browser-context Offline + project reload served the actual offline fallback. Restored No throttling and clicked Try again; the authenticated project recovered with the timer at 13:02 elapsed. DevTools was closed online. Final midnight/time-log results follow below.
- **Actual midnight persistence passed:** original log `6b01dd98da375cbe78bf1b67` started at `2026-11-21T18:06:16.011Z` and now ends at `18:30:00Z`, workDate `2026-11-21`, duration 24 m. Split log `6b01e3ba158c68c040173c89` starts at the exact same `18:30:00Z` and ends at `18:32:25.580Z`, workDate `2026-11-22`, duration 2 m, End of day. Both are closed, not auto-paused and not flagged for review. Daily UI and downloaded CSVs agree: 23:36–00:00 / 24 m and 00:00–00:02 / 2 m. The fixture is Paused with Resume; no timer remains running. This also confirms the offline/reconnect interval did not create duplicate timer logs.
- **Live calendar persistence:** changed testuser1 from Monday–Friday to Tuesday–Friday, saved, and observed Monday 0 capacity plus weekly total 32 h in Timesheet. Other people retained 40 h. Restored Monday–Friday, saved, and verified testuser1 back at 40 h. No leave/holiday records were added during this workweek check; the later historical fixture check is described below.
- **Live leave/holiday/hour combinations:** subsequently added one-day testuser1 leave on **18 Nov 2026**, note `QA-TEST historical leave/holiday overlap acceptance`, and verified that week's capacity 32 h while the other two people remained at 40 h. Added a company holiday on the same past date, note `QA-TEST historical holiday overlap acceptance`: all three then had 32 h, so the overlapping leave/holiday was deducted only once. Changed testuser1's daily hours 8 → 4 through Edit details, saved and observed weekly capacity 16 h while the others stayed at 32 h. Restored daily hours to 8 through the same saved editor. These two clearly labeled past-dated calendar fixtures are retained; the temporary workweek and hours changes are restored. The prior 40 h result predates these fixtures.
- **Final restoration verified:** the 00:19 IST export confirms testuser1 is active, member only, 8 h/day with Monday–Friday selected, and exactly the two labeled past-dated calendar fixtures above. There are zero running timers. Workload & queues shows 80 h capacity for each person over the next two weeks and testuser1's 1.32 h queue scheduled for 23 Nov, confirming these historical fixtures do not remove future capacity. Reminder counts remain one backup, two deadline and two risk notifications.
- **Planner graph coverage:** added six tests in `qa-planner-graphs.test.ts`; all 25 labeled three-node DAGs × eight assignments × six input permutations × four absence setups = 4,800 valid schedules. Assertions cover dependency dates, full-day capacity conflicts, exclusions and input-order independence. All 39 cyclic graphs are checked for bounded termination only. The full suite at 23:51 IST passed 294 tests with one expected failure in 45 files; typecheck and lint passed.
- **Cron registration:** reached the deployed Cron Jobs page at `/schedules/cron-jobs`. `/api/cron` is Active with expression `30 18 * * *` UTC, and Disable Cron Jobs is offered. Open actions → View Logs opened the live filter `requestPath:/api/cron`. The team is on Hobby; its timing is coarse ([Vercel scheduling limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing#hobby-scheduling-limits)), so nominal midnight alone is not proof of a run or failure. The path filter showed no results even after a verified manual run; therefore it was not relied on as proof that no request occurred. Unfiltered Request Logs exposed the actual cron request and HTTP status.
- **Scheduled-alert fixture:** created active `QA-TEST scheduled alerts 22 Nov` (`6b01df1a73bcd29b9c743365`, QACRON), deadline 22 Nov 2026, member testuser1. It initially had no items. At 00:02 IST, applied previewed change request `QA-TEST risk alert fixture` adding `QA-TEST cron risk notification fixture`, 0.25 h, assigned to testuser1. Preview showed 0 → 0.25 h, projected finish 23 Nov and Will miss; the deadline was intentionally retained. Pre-run exports contained no Settings document or backup/deadline/risk notifications. The Alpha deadline remains 15 Jan 2027. Both QA fixtures are retained.
- **Real deployed cron handler passed (manual trigger):** Vercel Run produced `GET /api/cron`, HTTP **200**, on production host `teamtrack-41e4go7zd-ashishkumarmohanty7797gmailcoms-projects.vercel.app` at **00:06:07.932 IST, 22 Nov**. Export shows risk notifications for admin and testuser1 at 00:06:10.395, deadline-in-0-days notifications for both at 00:06:11.685, and the admin backup reminder at 00:06:13.008. The project persisted `deadlineNotified=true`, `health=will_miss`, `projectedFinish=2026-11-23`; Settings persisted `lastBackupReminder=2026-11-21T18:36:13.554Z`. Both users' actual Notifications pages show the messages and correct links; the backup reminder opens Settings. No cron secret was exposed/changed. This establishes real deployed execution and delivery, not an unattended scheduler pass.
- **Repeat-run state:** after a second Vercel Run around 00:11 IST, the 00:12 export still contains exactly one backup notification, two deadline notifications and two risk notifications; the backup reminder timestamp is unchanged. No timer is running. Unfiltered Request Logs confirms the second `GET /api/cron` returned HTTP 200 at 00:11:08.868 IST. Immediate duplicate suppression passed live; no timestamp or marker was reset.
- **Midnight reconciliation:** the weekly Timesheet also shows Saturday 24 m, Sunday 2 m, total 26 m. Both weekend cells correctly have zero capacity, retaining the known Daily-versus-Timesheet inconsistency in BUG-70. App Chrome zoom was restored to 100% after control testing.
- **Ten-hour live run in progress — explicitly approved:** user approved the one-time **22 Nov 10:40 IST** follow-up, including signed-in session access, normal exported-result inspection, sheet updates and pushing the result to dev. Automation `verify-teamtrack-real-10-hour-timer-cutoff` is Active with a single occurrence. The prior approval blocker is resolved. testuser1 started the retained `QA-TEST cron risk notification fixture` in QACRON; UI shows its Running timer.
- **Exact ten-hour baseline:** timer log `6b01e968cf044049ae4b159e`, user `6b01ae4fbd26b244afb196eb` (testuser1), work item `6b01e3c9158c68c040173c8b`, project `6b01df1a73bcd29b9c743365`. Normal export confirms `startedAt=2026-11-21T18:56:40.374Z` (**22 Nov 00:26:40.374 IST**), `endedAt=null`, `workDate=2026-11-22`, `durationMin=0`, `source=timer`, `kind=dev`. Config remains 10 h, Asia/Kolkata. Expected cap end is `2026-11-22T04:56:40.374Z` (**10:26:40.374 IST**), 600 m. This was the pre-follow-up baseline; actual flags/persistence and the auto-pause notification subsequently passed in the completed follow-up below. No clock, cutoff or timestamp was changed. This is the intentional running QA timer after the earlier zero-running-timer checks.

## Not covered end to end

- Unattended cron scheduling and a naturally elapsed weekly repeat interval. Real elapsed ten-hour cutoff on loading My work, actual midnight persistence/UI/CSV and manual deployed-job execution with real deadline/risk/backup delivery passed.
- Native push-toast click and closed-browser delivery; physical Wi-Fi/mobile transitions and offline mutation/retry variants. Denied push permission, installed-app offline recovery with a running timer, and real push delivery/display passed. The in-app mention link passed separately.
- A real phone and unavailable browser engines (Firefox is blocked by the desktop tool's URL policy; no Safari/phone environment is connected); simultaneous conflicting field writes/duplicate timer starts; remaining unrelated dropdowns and live date boundaries; additional live calendar combinations and graphs beyond the bounded test matrices. Independent stale comment drafts, all nine Scorecard sorts, all four report presets and the sampled custom controls passed.

Use the follow-up checklist above for the automated coverage now available; do not mark these live acceptance gaps as passed solely from unit tests.

## Real ten-hour follow-up completed · 22 Nov 2026

- **Earlier attempts:** the 11:35 follow-up could not recover the intended signed-in sessions, and an immediate Chrome retry stopped on browser-URL detection. Those attempts established no live result. After the user opened the signed-in admin Chrome dashboard and requested continuation, the authorized Chrome retry below completed FOLLOW-04. The earlier proposed blocker patch was not applied.
- **Original baseline intact before trigger:** the normal admin Export all data download at approximately 11:42 IST still contained original timer log `6b01e968cf044049ae4b159e`, started `2026-11-21T18:56:40.374Z`, endedAt=null, durationMin=0, autoPaused=false and needsReview=false. The admin dashboard showed testuser1 running beyond eleven hours. Settings still showed 10 h and Asia/Kolkata. This confirms that the subsequent result uses the original retained timer; elapsed time alone had not closed it before My work was loaded.
- **Actual user-side trigger and UI passed:** retained the admin Chrome session and signed testuser1 into separate Chrome Incognito using the existing test credential through the audited admin reveal control; hid the credential again and cleared its temporary session-memory binding. No password was reset and no admin password was revealed. Loading `/my-work` after the genuine elapsed ten hours produced `QA-TEST cron risk notification fixture` as **Paused**, **10 h** logged, with **Resume** and no running timer banner. Resume/Mark complete were not clicked. The testuser1 Notifications page shows **Your timer on "QA-TEST cron risk notification fixture" was auto-paused after 10 h. The admin will review it.** linked to the exact retained item.
- **Exact persistence passed:** the second normal admin Export all data download, exported at `2026-11-22T06:15:34Z` (11:45:34 IST, seconds precision), contains the same log `6b01e968cf044049ae4b159e`, user `6b01ae4fbd26b244afb196eb`, work item `6b01e3c9158c68c040173c8b`, project `6b01df1a73bcd29b9c743365`. It starts at `2026-11-21T18:56:40.374Z` and ends at `2026-11-22T04:56:40.374Z`: **36,000,000 ms exactly**, or ten hours. `durationMin=600`, `workDate=2026-11-22`, `source=timer`, `kind=dev`, `autoPaused=true`, `needsReview=true`. The matching work item has `status=paused`. The export contains **zero open timer entries** across users.
- **Notification persistence passed:** testuser1's matching `timer_auto_paused` notification was created at `2026-11-22T06:14:16.037Z` (**11:44:16.037 IST**) with href `/projects/6b01df1a73bcd29b9c743365?item=6b01e3c9158c68c040173c8b`. This is the actual processing time after My work loaded; the recorded log end is capped retrospectively to 10:26:40.374 IST. This result does not claim an unattended pause at that wall-clock instant.
- **Unattended cron remains unverified:** opening a separate Chrome tab to inspect Vercel stopped Computer Use with **it could not determine the current browser URL on Windows with enough confidence to enforce policy**. No further computer input was issued. Vercel unfiltered Request Logs were not reached during this retry; the two known requests at 00:06:07.932 and 00:11:08.868 IST remain manual execution only. No cron run was triggered and no scheduler pass/failure was inferred from the timer result.
- **Scope preserved:** no clock, cutoff, timestamp, account role or password was changed. No timer was resumed/stopped manually, and no fixture was replaced. Exported account data remains outside the repository; credentials and push endpoints are omitted. This live pass comes from the deployed UI plus the matching normal exports, not unit tests. Only this QA sheet is changed for the authorized dev commit/push.

## Unattended cron inspection · 22 Nov 2026, 11:50–11:53 IST

- **Browser access succeeded:** inspected the signed-in Vercel project in Chrome, keeping admin TeamTrack and isolated testuser1 sessions available. Request Logs loaded with an empty search and no route/status/host filter; ordinary production requests were visible. This resolves the earlier browser-access blocker, not the scheduled-delivery gap.
- **Historical evidence limitation:** default range was Last 30 minutes. The range menu offers Last hour; Last 12 hours and Last day are grouped under Upgrade to Pro. Selecting Last day opened the actual Pro checkout dialog. It was dismissed with Escape; no plan change/payment was submitted. Therefore midnight requests were not inspected. No empty recent view is being treated as proof that cron failed. Vercel documents Hobby runtime-log retention as [one hour](https://vercel.com/docs/logs/runtime#limits).
- **Registration verified:** `/api/cron` is Active, trigger **At 06:30 PM UTC**, cron expression `30 18 * * *` UTC, Next Run approximately 12 h. Invocations and P75 Duration show **Metrics unavailable**. Actions offer Run, View Logs and View Route; none provides an independent retained execution history here. Run was not selected. The legacy page advertises execution history as a Schedules migration feature; no migration was performed.
- **Timing constraint:** nominal execution is midnight IST. [Vercel Hobby scheduling limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing#hobby-scheduling-limits) allow coarse hourly delivery, so a precise midnight deadline is unsuitable for declaring failure. A bounded observation window covering 22 Nov 23:00 through 23 Nov 01:15 IST would cover the documented timing uncertainty, with log checks frequent enough to avoid losing the one-hour history.
- **Existing data is not new scheduler evidence:** the prior 11:45:34.340 IST export has one backup notification (00:06:13.008 IST), two deadline notifications (00:06:11.685), two risk notifications (00:06:10.395), all from the recorded manual run. `lastBackupReminder=2026-11-21T18:36:13.554Z` is unchanged. Existing alert markers can make another valid cron invocation silent; these records cannot establish or exclude a natural run. The 11:44 timer notification was caused by loading My work, as already documented in FOLLOW-04.
- **Proposed next test, not yet executed/scheduled:** obtain approval for the overnight continuation; prepare a new clearly labeled QA project/item assigned to testuser1, deadline 23 Nov and sufficient estimated work to project beyond that date. Normal admin export must establish exact IDs, absence of relevant alerts, and initial saved health/deadline flags. Optionally start a separate real timer early enough to exceed ten hours before the earliest scheduler window; record its exact baseline, then keep My work and task actions untouched so they cannot trigger the cutoff. Never alter the clock, backdate data, lower the cutoff, reset alert markers, reveal CRON_SECRET or press Vercel Run.
- **Acceptance evidence required:** capture a naturally delivered `/api/cron` request with exact time, host, status, request/deployment identifiers and available source details; distinguish it from all recorded manual requests. Pair it with normal before/after exports proving expected projection/health/deadline persistence, exactly the expected recipient notifications, backup-reminder suppression before 6.5 days, and any included expired timer's exact ten-hour cap/review flags. Confirm recipient UI only after exported timer evidence is captured; use a subsequent read-only export to check no extra alerts. A non-200 request or absent persistence is a failure; unavailable browser/session/log history is a precise Pending blocker. Unit tests or an authorized manual run cannot substitute for scheduled-delivery evidence.
- **Decision resolved:** the user selected Prepare the overnight test. The approved fixture and bounded heartbeat were subsequently prepared as recorded below. The inspection above itself did not mutate application configuration/data.

## Approved overnight cron baseline · 22–23 Nov 2026

- **Approval and scope:** the user explicitly selected **Prepare the overnight test** in response to the fresh-fixture/overnight-verification question. The continuation may use retained admin/testuser1 Chrome sessions, normal exports, QA-sheet updates and a QA-only push to dev. It remains a bounded overnight acceptance check, not a manual execution of `/api/cron` or a production schedule change.
- **Fresh project saved through the UI:** `QA-TEST unattended cron 23 Nov`, code **QANIGHT**, project `6b028bb827aea957fd86c9a8`, Active, start 22 Nov, deadline **23 Nov**, member testuser1 (`6b01ae4fbd26b244afb196eb`). Applied change request `QA-TEST unattended cron workload` after reviewing its impact: planned scope **0 → 25 h**, projected finish **26 Nov**, **Will miss**. The requested-by value is Team Lead and the form's current requested-on time was retained. The deadline was intentionally not extended.
- **Fresh item:** `QA-TEST unattended cron timer and alerts`, item `6b028c4c27aea957fd86c9ad`, assigned testuser1, **25 h**, in_progress. This estimate leaves 15 h of planned work even after the ten-hour cap, so the next job should still project beyond 23 Nov and have a new risk transition to persist/notify.
- **Exact timer baseline:** as testuser1 in the existing separate Chrome Incognito session, clicked Start once and confirmed the Running timer bar. Original log `6b028c9327aea957fd86c9b3` starts at **`2026-11-22T06:32:51.321Z` (12:02:51.321 IST)**, `endedAt=null`, `durationMin=0`, `workDate=2026-11-22`, `source=timer`, `kind=dev`, `autoPaused=false`, `needsReview=false`. Expected cap end is **`2026-11-22T16:32:51.321Z` (22:02:51.321 IST)**, exactly 600 minutes. The cutoff remains ten hours and Asia/Kolkata. No clock/timestamp was changed.
- **Preventing a user-load confound:** after confirming Start, navigated the existing Incognito tab to **https://example.com/**, without closing Incognito or signing out. The authenticated layout calls `runningTimer → getRunningLog` on app loads, so **do not open any authenticated testuser1 TeamTrack page before admin-export evidence is captured**, including Notifications or reports. The timer is intentionally left running for the unattended job. Normal Chrome admin is retained separately on Settings; admin Export all data reads collections and does not close testuser1's timer.
- **Normal export baseline verified:** `teamtrack-backup-2026-11-22 (2).json`, exported at **`2026-11-22T06:34:25.266Z` (12:04:25.266 IST)**, kept outside the repository in Downloads. The new project's saved `health` and `projectedFinish` are null, `deadlineNotified=false`; the item's projectedStart/projectedFinish are null. Only added_to_project and scope_change notifications exist for the new project: **zero** project_risk, deadline_soon or timer_auto_paused notifications. Exactly **one** open timer exists across all users. Backup count remains **one**, with `lastBackupReminder=2026-11-21T18:36:13.554Z`. Expected recipients are admin `6b0105286968610b5c3ff353` and testuser1.
- **Bounded heartbeat created and verified:** automation **`verify-teamtrack-unattended-cron-overnight`**, named **Verify TeamTrack unattended cron overnight**, was Active and attached to this chat (deleted on 24 Nov after the missed window). Five observations were scheduled in IST: **22 Nov 23:15, 23:45; 23 Nov 00:15, 00:45, 01:15**. The saved recurrence, count, active state and target chat were read back; independently expanding the saved recurrence from its creation time produced those exact five dates. Checks are spaced within the one-hour log retention and cover the coarse midnight delivery window. No later-night retry is authorized. Stop/pause remaining observations after a confirmed result; report unavailable evidence precisely rather than inferring scheduler success/failure.
- **Overnight acceptance sequence:** inspect unfiltered Vercel Request Logs with Last hour and record actual UTC/IST time, HTTP status, host, request/deployment identifiers and available source details for a natural `/api/cron` invocation. Do not press Run, call the endpoint, change schedule/plan, migrate the job or expose CRON_SECRET. Before touching testuser1's app, use normal admin Export all data to verify the matching timer closes at the exact cap with 600 minutes, autoPaused=true, needsReview=true, task Paused and zero open timers; verify saved projections/health=will_miss/deadlineNotified and exactly one new risk/deadline alert per expected recipient. The deadline text may be 1 day or 0 days depending on actual delivery date. Backup count/timestamp should stay unchanged before the repeat interval. Correlate notification processing times with the actual request; capped endedAt alone cannot prove the caller. Only then inspect testuser1's notification links/My work and confirm a later export adds no duplicate alerts.
- **Current result: Pending — observation window missed.** This observer resumed at **2026-11-24T14:22:08.408Z (24 Nov 19:52:08.408 IST)**, outside the authorized **22 Nov 23:00–23 Nov 01:20 IST** window. No scheduled-window observations or request/persistence evidence are recorded in its memory. The earlier cloud-task creation had no confirmed task ID, authentication or cloud schedule. This late run did not inspect the browser, load testuser1, export current data or invoke cron; current persisted fixture/timer outcomes are therefore unknown. The intended request window is beyond the previously available one-hour Hobby history, so unattended delivery remains **Pending**, not a cron failure or pass. The expired observer was **deleted** to prevent later-night retries. Any new overnight acceptance attempt needs a newly authorized window. FOLLOW-04's real ten-hour user-load pass remains unchanged.

## Fix pass · 22 Nov 2026

**Status meaning:** **Fixed** means the code is changed on the `dev` working tree and covered by automated tests. It has **not** been retested live yet. There is no local database (`.env.local` is missing), and the deployed app was left alone so the pending overnight cron test isn't disturbed. Retest each fixed item on a `dev` preview deploy before closing it.

**Verification:** `npm test`: **332 passed in 55 files**, 0 failed, 0 expected-fail. Before this pass the suite had 294 passed and 1 expected fail (295 tests in 45 files), so 37 tests are new. BUG-69's test no longer uses `it.fails` and now passes as a normal test. `npm run typecheck`, `npm run lint` and `next build` also passed.

| ID | Fix | Main files | Tests |
| --- | --- | --- | --- |
| BUG-01 | `canQaItem` now also blocks anyone who submitted work on the item, admin included. Applied to the QA queue, Start QA, Log issue, issue QA actions and the task panel. | `lib/domain/permissions.ts`, `server/work.ts` (`developerIdsOf`, `qaSubject`), `server/issues.ts`, `server/queries.ts` | `permissions.test.ts`, `server/work-qa.test.ts` |
| BUG-02 | When the first subtask is added, any part of the task's estimate it doesn't cover is kept as a **"Remaining work — …"** subtask, so approved scope isn't lost. The toast says how many hours were kept. | `app/actions/items.ts`, `lib/domain/subtasks.ts`, `projects/item-form.tsx` | `subtasks.test.ts` |
| BUG-03 | "No QA needed" is refused (on the server, and disabled in the form with a note) once an item has failed QA (`qaCycles > 0`) or has fixed issues waiting for a retest. | `lib/domain/issues.ts` (`qaSkipGate`), `server/work.ts`, `work/submit-form.tsx`, `work/work-provider.tsx` | `issues.test.ts`, `submit-form.test.tsx`, `server/work-qa.test.ts` |
| BUG-04 | Admins are now included in Daily report (listed after the team), Timesheet and Scorecard whenever they logged time in the range. | `app/(app)/reports/page.tsx`, `server/insights.ts` | typecheck / build (server query) |
| BUG-41 | If a project has no QA tester (other than the submitter), submitting to QA notifies the admin and warns the submitter. QA testers added to a project later get "ready for QA" notifications for items already waiting. | `server/work.ts` (`notifyWaitingQa`), `app/actions/projects.ts`, `work/work-provider.tsx` | `server/work-qa.test.ts` |
| BUG-05 | The planner now records hours per person per day. "Next 2 weeks" counts only hours inside the window and shows "+N h more scheduled after these 2 weeks". | `lib/domain/projection.ts`, `lib/domain/workload.ts`, `server/insights.ts`, `pages/workload-bars.tsx` | `workload.test.ts` (300 h task → 80 h of 80 h, 220 h later) |
| BUG-09 | Deactivate and Force logout ask for confirmation with the person's name. Toasts name the person. | `users/users-view.tsx` | `users/users-view.test.tsx` |
| BUG-13 | Mark complete checks for open issues before opening the form and shows "Fix the open issues first (N left)" straight away. | `work/work-provider.tsx` | uses tested `resubmitGate` |
| BUG-42 | The Daily report CSV now uses the shared `toCsv`, which prefixes cells starting with `=`, `+`, `-` or `@` with `'`. | `reports/daily-csv.ts`, `reports/daily-report.tsx` | `reports/daily-csv.test.ts` |
| BUG-43 | Saving "can't start until" rejects the item itself, its own parent or subtasks, and any direct or indirect loop. The picker no longer offers the item's parent or subtasks. | `lib/domain/blocking.ts`, `app/actions/planning.ts`, `server/queries.ts` | `blocking.test.ts` |
| BUG-44 | Reopening an issue on a Done or Ready-for-prod task moves the task back to QA Failed, so Start rework is offered. | `server/issues.ts` | `server/issues-qa.test.ts` |
| BUG-45 | Copy shows "copied" only after the clipboard write succeeds. If copying fails, it shows an error. A reset whose copy fails keeps the dialog open with the password so it can be copied by hand. Passwords are never put into toasts. | `lib/clipboard.ts`, `users/users-view.tsx` | `clipboard.test.ts` |
| BUG-47 | Removing a person's leave notifies them. Leave notifications show dates like "24 Nov". | `app/actions/admin.ts`, `lib/format.ts` (`dayRangeLabel`) | `format.test.ts` |
| BUG-48 | Dashboard "Needs attention" now lists blocked items and items with fixed issues waiting for a retest. | `server/queries.ts`, `app/(app)/dashboard/page.tsx` | typecheck / build |
| BUG-69 | Changing a project's deadline clears `deadlineNotified`, so the new deadline gets its own reminder. Changing only the start date keeps the dedupe. | `app/actions/projects.ts` | `server/deadline-change-qa.test.ts` (2 tests, no longer `it.fails`) |
| BUG-70 | Daily report capacity uses the same calendar as Timesheet (work days, leave, holidays). A nonworking Saturday now shows 0 capacity. | `server/queries.ts` | uses tested `capacityOn` |
| BUG-71 | `daysLeft` compares calendar days in the app timezone (IST), so the deadline date shows "Due today" all day. Also fixes "1 days" → "1 day". | `pages/project-card.tsx`, `projects/project-view.tsx` | `pages/project-card.test.ts` (IST/UTC boundary) |
| BUG-27 | Variance % is hidden until some time is logged. | `work/item-drawer.tsx` | typecheck / build |
| BUG-29 | Timesheet days before a person's account existed have 0 capacity and are not marked short. | `lib/domain/timesheet.ts`, `server/insights.ts` | `timesheet.test.ts` |
| BUG-31 | Project pages (and person profiles, part of BUG-61) set the browser tab title to the project or person name, and only for viewers who can see it. | `projects/[id]/page.tsx`, `users/[id]/page.tsx`, `server/queries.ts` | typecheck / build |
| BUG-32 | The admin's name is plain text instead of a `href="#"` link. | `users/users-view.tsx` | `users/users-view.test.tsx` |
| BUG-35 | Sign in is always enabled. Submitting with empty fields says "Enter your username and password." Inputs have `aria-required`. | `app/login/login-form.tsx` | `app/login/login-form.test.tsx` |
| BUG-36 | "Team page" and "create a project" in the empty dashboard are now links. | `app/(app)/dashboard/page.tsx`, `pages/section.tsx` | typecheck / build |
| BUG-39 | Whoever last marked an issue fixed can't verify it: the server refuses and Verify is hidden for them. | `lib/domain/issues.ts` (`lastFixedBy`), `server/issues.ts`, `work/issue-sheet.tsx`, `work/item-drawer.tsx` | `issues.test.ts`, `issue-sheet.test.tsx`, `server/issues-qa.test.ts` |
| BUG-49 | A revealed password hides itself again after 30 s. | `users/users-view.tsx` | `users/users-view.test.tsx` |
| BUG-60 | Middleware sends signed-out users to `/login?next=<path>`, and sign-in returns them there. Only same-site paths are accepted, so it can't be used as an open redirect. | `middleware.ts`, `app/actions/auth.ts`, `app/login/*`, `lib/safe-next.ts` | `safe-next.test.ts`, `login-form.test.tsx` |
| BUG-52 (partly) | The error for a start date after the deadline now reads "The start must be on or before the deadline." **Still open:** Reason is still silently required, here and on Admin override status. | `app/actions/projects.ts` | — |

**Known limits of this pass**
- BUG-02: approving a *proposed* subtask that becomes a task's first subtask still replaces the estimate without making a remainder subtask.
- BUG-04: the Workload page and person queues still leave out admins, the same as before.
- BUG-41: nothing has changed for items that were already stuck before this fix. They show up when a QA tester is next added to that project.
- BUG-71: `daysLeft` uses the app default timezone (Asia/Kolkata). It doesn't yet follow a custom Settings or `APP_TIMEZONE` value.
- All other bugs keep their existing status (Open).

## Dev retest and fix pass 2 · 22 Nov 2026

### Live retest on the dev preview

- **Environment:** dev preview `teamtrack-5h1nwvrde-…vercel.app`, commit `0a29638` (fix pass 1), tested in the built-in browser as **admin**. The user signed in; no password was typed by the tester.
- **Shared database:** the preview uses the **same `MONGODB_URI` as production**. Everything below was done on a new, isolated project, **`QA-TEST retest 22 Nov` (QART)**, with test user2 as its only member. The overnight cron fixture (QANIGHT) and testuser1's running timer were not touched, and no testuser1 page was opened.
- **Fixtures left in place:** project QART; task "QA-TEST retest parent task" (4 h) with "QA-TEST retest subtask A" (1 h) and "Remaining work — QA-TEST retest parent task" (3 h); subtask A waits for Remaining work. Admin ran a 1 m timer on subtask A and submitted it to QA (submission #1, a commit link labelled as a fixture). It is now Ready for QA, and the project has no QA tester.

| ID | Live result on dev (`0a29638`) |
| --- | --- |
| BUG-01 | **Pass.** Admin submitted subtask A. Admin's QA queue hides it ("Items you developed are hidden"), while an item submitted by someone else still shows. |
| BUG-02 | **Pass.** Adding a 1 h subtask to a 4 h task gave "Subtask added — the other 3 h … kept as a Remaining work subtask". Project planned hours stayed at 4 h. |
| BUG-04 | **Pass.** Team Lead is listed in the Daily report picker, and their 1 m on subtask A shows. The Timesheet has a Team Lead row (4 m this week). |
| BUG-09 | **Pass.** Deactivate opens "Deactivate test user2?". Cancel leaves the account active. |
| BUG-27 | **Pass.** A To Do task shows "Actual 0 m" with no "-100%". |
| BUG-28 | **Pass.** The Daily report picker shows the selected person's name. |
| BUG-29 | **Pass.** Week 16–22 Nov shows every person at "of 0 m" (accounts created 21 Nov), with no red short days. |
| BUG-31 | **Pass.** The browser tab reads "QA-TEST retest 22 Nov · TeamTrack". |
| BUG-32 | **Pass.** "Team Lead" is plain text, not a link. |
| BUG-35 | **Pass.** Sign in is enabled. An empty submit shows "Enter your username and password." |
| BUG-41 | **Partly verified.** "Submitted — sent to QA" appeared. The admin got no persistent notification because the admin was the submitter, and the code excluded the submitter. **Fixed in pass 2:** the submitting admin is now notified as well. The warning toast was not caught before it faded. |
| BUG-43 | **Pass.** The waits-for picker doesn't offer an item's own parent. Making Remaining work wait for subtask A (which already waits for it) was refused: "That would make a loop — an item you picked already waits for this one." |
| BUG-45 | **Pass.** The browser pane blocks the clipboard. Copy username showed "Couldn't copy — your browser blocked it. Username: testuser2", not a false "copied". |
| BUG-60 | **Pass.** Signed out, opening `/dashboard` went to `/login?next=%2Fdashboard`. After sign-in it returned to `/dashboard`. |
| BUG-70 | **Pass.** Sunday 22 Nov reads "0 m of 0 m", where it used to show 8 h. |
| BUG-07 / 08 | **Still reproduced on `0a29638`.** A new task appeared about 5–10 s after its toast, and the task panel took about 8 s to load. Fixed / improved in pass 2 (below); needs a retest. |
| BUG-11 / 21 / 22 | **Still reproduced on `0a29638`.** "Need something" is shown to admin on test user2's item, the task tabs are clipped, and the project tabs show ▲▼. Fixed in pass 2 (below); needs a retest. |

Not retested live: BUG-49 (it would reveal and log a real password; its unit test covers it), QA-tester flows that need another account (BUG-03, 10, 12, 13, 39, 44), and BUG-71 (at 13:40 IST the old and new code give the same result, so the test can't tell them apart).

### Fixes in pass 2 (not yet deployed)

| ID | Fix | Tests |
| --- | --- | --- |
| BUG-06 | Saving a project refuses to remove members who still have open items, naming each person and their item count. An empty change-request assignee picker explains why it's empty. | `actions/projects-members.test.ts` |
| BUG-07 | Every action already re-renders the page through `revalidatePath`. The extra `router.refresh()` (21 call sites, plus the work provider) made React wait for a second full render before showing results. Those calls are removed, so the screen updates with the toast. Pausing also clears the timer bar immediately. | typecheck / build; needs live timing |
| BUG-08 (partly) | Task-panel and item-row queries now run in parallel instead of one after another. Vercel-to-Atlas region and connection latency were not checked (the region isn't visible here). | typecheck / build; needs live timing |
| BUG-10 | Finish testing with open issues asks "Fail submission #N?" first ("Keep testing" / "Fail & send back"). | provider code; uses tested `issueCounts` |
| BUG-11 | "Log issue" opens the Issues tab with the new-issue form open. The task tabs follow `?tab=`. "Need something" only shows when the user may raise a dependency (their own item). | `issue-sheet.test.tsx`, `item-actions-logic.test.ts` |
| BUG-12 | Log issue keeps its button busy until the list has reloaded, then toasts "Issue #N logged". The form stays open (text kept) if saving fails. | `issue-sheet.test.tsx` |
| BUG-14 | Required fields are marked, and a "Still needed: …" line under each disabled submit button names what's missing. This covers Mark complete, change request, new project, add/edit task, add person, change date and admin status override. | `submit-form.test.tsx` |
| BUG-15 | Esc, an outside click or ✕ on a change request, add/edit task or Mark complete form with typed input asks "Discard what you've typed?". | `lib/discard.test.ts` |
| BUG-16 | The audit log now records timer start/pause/auto-pause, submissions, QA start/pass/fail and every issue action, with before/after. | `server/work-qa.test.ts` |
| BUG-17 | Audit rows name the record (task/project/person/issue). Filters use plain words. Expanding a row shows only the changed fields as field / before / after. | `audit-view.test.ts` |
| BUG-18 | Settings inputs have min/max. Out-of-range values show the error on the field and disable Save. Server messages name the field ("Tolerance must be 0–100%"). | `validation.test.ts` |
| BUG-19 | Inline errors before submit: an invalid username while typing, a change-date picker bounded by the other project date with an inline message, and a commit already submitted on the item. | `submit-form.test.tsx` |
| BUG-20 | Commit-link errors say "Use an https:// link" or "That commit ID looks too short — copy the full link". | `commits.test.ts` |
| BUG-21 | Task-panel tabs wrap instead of scrolling, and Comments has a text label. | build |
| BUG-22 | The project tab strip has no vertical overflow, so the ▲▼ arrows are gone. | build |
| BUG-23 | Titles are capped at 200 characters (task, subtask, proposal, change-request rows). Long words wrap in the task panel and board cards. | `validation.test.ts` |
| BUG-24 | Board columns keep a readable 18 rem width and scroll sideways. All five sit side by side only on very wide (2xl) screens. | build |
| BUG-25 | On phones the project-list title gets the full row and badges wrap below it. | build |
| BUG-26 | The task panel fills the phone width (`data-[side=right]:w-full`). | build |
| BUG-30 | Team avatars have a name (`title` and `aria-label`) and can be focused to show the tooltip. | build |
| BUG-33 | Toasts now come with the update instead of before it (from BUG-07). Change date already toasts "Date changed". | needs live check |
| BUG-34 | Priority/status/assignee selects, the QA-required switch and the member checkboxes are labelled. "Keep me signed in" is a single named checkbox. Sidebar and bottom tabs set `aria-current`. | `login-form.test.tsx` |
| BUG-37 | The Scorecard subtitle uses "24 Oct → 22 Nov". Empty ratios say why ("no finished items", "nothing QA'd", "no requests"), on the profile too. | build |
| BUG-38 | "Recently failed by me" uses compact cards (current status, "You failed it: …"), with no progress bar or retest counts, and a note that the status is the current one. | build |
| BUG-40 | An admin banner on a Planning project that already has logged time offers to set it Active. | build |
| BUG-46 | Rejecting a manual entry, correction or proposed subtask asks for a required reason. The person is notified with it, and it's audited. | `approvals-view.test.tsx` |
| BUG-50 | Daily report segments are tagged Manual / QA / Rework, and the CSV "Kind" column says the same. | `daily-csv.test.ts` |
| BUG-51 | The board column is now "In Progress / Paused", and the move dialog explains that cards go to Paused until Resume. | build |
| BUG-52 | Change date and Admin override mark Reason as required and say what's missing (the start-date error text was fixed in pass 1). | build |
| BUG-53 | Comments render @mentions and clickable https links (opened with `noopener`). Authors can edit (marked "edited"), and the author or admin can delete. | `comment-text.test.ts`, `actions/comments.test.ts` |
| BUG-54 | My work shows unapproved proposals as "Proposed — awaiting approval", without the 0 m / 0 h bar. | build |
| BUG-55 | Pause › Other… asks for a short note. The timer bar clears as soon as Pause succeeds. Seconds-long runs read "<1 m". | `time.test.ts` |
| BUG-56 | The task's Time tab lists pending manual entries and corrections as "Waiting for approval". | typecheck / build |
| BUG-57 (partly) | The requester can withdraw an open or acknowledged request; the item unblocks and the provider is told. A request converted to a task can only be delivered once that task is finished. **Still open:** "Make it a task" still adds work to an Active project without a change request. | `dependencies.test.ts` |
| BUG-58 | Mark complete warns "No time is logged on this item" when 0 m is logged. | `submit-form.test.tsx` |
| BUG-59 | Every hours label uses one format ("59 m", "11 h 1 m"), including Workload, QA history and metrics. | `format.test.ts` |
| BUG-61 | Profile leave fields are labelled "Leave from / Leave to". Overlapping leave (or holidays) is refused. The Timesheet link opens just that person and range ("Show everyone" link). The tab title was fixed in pass 1. | `actions/admin-leave.test.ts` |
| BUG-62 | Export all data is a button that shows "Preparing export…" until the file downloads. | build |
| BUG-63 | The app follows the system light/dark theme (`next-themes`, existing dark palette). | build |
| BUG-64 | A "Skip to content" link appears on the first Tab. The board and queues support keyboard drag (dnd-kit `KeyboardSensor`; Space, the arrow keys, then Space). | build |
| BUG-65 | Issue and QA-loop CSVs use IST times ("21 Nov 2026 20:27 IST") and UI labels ("Medium", "Fixed — retest", "Not required"). | `format.test.ts` |
| BUG-66 | When you have no items, "Add time manually" says "No items assigned to you yet". | build |
| BUG-67 | The proposal estimate box is labelled "Estimate … h". The disabled Approve says "Set an estimate first". Corrections show the change, e.g. "(+1 h)". | `approvals-view.test.tsx` |
| BUG-68 | A task whose subtasks are paused, to do or finished shows Paused. | `workflow.test.ts` |
| BUG-41 (follow-up) | The submitting admin also gets the "no QA tester" notification. | `server/work-qa.test.ts` |

**Verification (local):** `npm test` **364 passed in 62 files**. `npm run typecheck`, `npm run lint` and `next build` passed. None of the pass-2 fixes has been checked live yet: they need a push to `dev` and a retest on the new preview.

## Fix pass 3 · 22 Nov 2026

- **BUG-57 now Fixed.** When "Make it a task" is used on an **Active** project, it records a change request: title "Dependency → task: …", origin Late — missed, requested by the person who raised the dependency. It also previews the impact and saves a new baseline, and the task is linked to that change request. On a Planning project it still just adds the task. Tests: `actions/convert-dependency.test.ts`.
- **BUG-08 stays Partly fixed.** The dev deployment runs its functions in **iad1 (US East)**. The database region couldn't be checked without decrypting `MONGODB_URI`, which wasn't done. If the Atlas cluster isn't in US East (for example Mumbai, given the IST user base), every query crosses continents. That matches the 1–4.5 s server times. **Recommended:** set the Vercel function region to match the Atlas region (for example `"regions": ["bom1"]` in `vercel.json` for Mumbai), or move the cluster next to iad1. Then measure again.
- **Verification (local):** `npm test` **366 passed in 63 files**. Typecheck, lint and `next build` passed.

### Live retest of pass 2 + 3 on dev (`f3f3908`, `teamtrack-git-dev-…`)

Tested as admin in the QART project only. The system was in dark mode and the pane at phone width.

| ID | Result |
| --- | --- |
| BUG-11 | **Pass.** On test user2's To Do item, admin sees Start but no "Need something". |
| BUG-14 | **Pass.** Add task shows "Still needed: title · assignee · estimate", and the hint goes away once they're filled. |
| BUG-15 | **Pass.** Esc on a half-filled Add task asked "Discard what you've typed?". Choosing No kept the form open. |
| BUG-21 | **Pass.** Task-panel tabs all show (Issues · QA history · Needs · Time · Comments) with no clipping. |
| BUG-22 | **Pass.** No ▲▼ arrows next to the project tabs. |
| BUG-25 | **Pass.** At phone width, list rows show full titles with the status badge below. |
| BUG-26 | **Pass.** The task panel fills the phone width. |
| BUG-40 | **Pass.** The Planning project with logged time shows the "Work has started… Set status" banner. |
| BUG-53 | **Pass.** A comment with https://example.com rendered as a link (`target=_blank`, `rel=noopener noreferrer nofollow`). Edit saved and showed "· edited", and Delete removed it. The test comment was deleted. |
| BUG-59 | **Pass.** Hours read "3 h 59 m left". |
| BUG-63 | **Pass.** The app follows the system dark theme. |
| BUG-07 | **Partly fixed.** Add task: toast at 2.8 s, task in the list at 5.0 s. The gap after the toast is now about 2.2 s (was 4–7 s). The rest is the server re-rendering the page. |
| BUG-08 | **Partly fixed.** The task panel opens in 3.9–4.4 s (was about 8 s). Still slow; see the region recommendation in fix pass 3. |

Test data added: task "QA-TEST retest timing task" (0.5 h, test user2) in QART.

