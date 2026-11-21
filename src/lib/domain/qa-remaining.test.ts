import { describe, expect, it } from "vitest";
import { capacityBetween, type DateRange } from "./capacity";
import { project, type PItem } from "./projection";
import { closeSegment } from "./timer";
import { isLocked, recordFailedLogin } from "./lockout";
import { canQaItem } from "./permissions";
import { dependencyTransition } from "./dependencies";
import { finishTestingGate, issueTransition, resubmitGate } from "./issues";
import { transition } from "./workflow";

// Independent calendar oracle: enumerate UTC dates without using the production
// capacity helpers. These checks exercise real domain functions, not the live DB.
const dateAt = (offset: number) => new Date(Date.UTC(2026, 10, 23 + offset)).toISOString().slice(0, 10);
const absences: { leaves: DateRange[]; holidays: DateRange[] }[] = [
  { leaves: [], holidays: [] },
  { leaves: [{ from: "2026-11-24", to: "2026-11-26" }], holidays: [] },
  { leaves: [], holidays: [{ from: "2026-11-25", to: "2026-11-27" }] },
  { leaves: [{ from: "2026-11-24", to: "2026-11-26" }], holidays: [{ from: "2026-11-25", to: "2026-11-27" }] },
];
const workDaysFor = (mask: number) => Array.from({ length: 7 }, (_, day) => day).filter((day) => mask & (1 << day));
const unavailable = (date: string, ranges: DateRange[]) => ranges.some(({ from, to }) => from <= date && date <= to);

describe("remaining QA: planner calendar matrix", () => {
  it("checks 1,536 capacity combinations, including overlapping leave/holidays", () => {
    for (let mask = 0; mask < 128; mask++) {
      for (const hoursPerDay of [0.5, 4, 8]) {
        for (const absence of absences) {
          const workDays = workDaysFor(mask);
          let expected = 0;
          for (let day = 0; day < 14; day++) {
            const date = dateAt(day);
            const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
            if (workDays.includes(weekday) && !unavailable(date, [...absence.leaves, ...absence.holidays])) expected += hoursPerDay;
          }
          expect(capacityBetween(dateAt(0), dateAt(13), { workDays, hoursPerDay, leaves: absence.leaves }, absence.holidays), `mask=${mask}, hours=${hoursPerDay}, absence=${JSON.stringify(absence)}`).toBe(expected);
        }
      }
    }
  });

  it("checks 6,096 effort/capacity/workweek/absence scheduling combinations", () => {
    for (let mask = 1; mask < 128; mask++) {
      for (const hoursPerDay of [0.5, 4, 8]) {
        for (const absence of absences) {
          for (const daysOfEffort of [0.5, 1, 1.5, 3]) {
            const estimateHours = hoursPerDay * daysOfEffort;
            const workDays = workDaysFor(mask);
            const expectedDates: string[] = [];
            for (let day = 0; day < 70 && expectedDates.length < Math.ceil(daysOfEffort); day++) {
              const date = dateAt(day);
              const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
              if (workDays.includes(weekday) && !unavailable(date, [...absence.leaves, ...absence.holidays])) expectedDates.push(date);
            }
            const item: PItem = { id: "item", projectId: "p", assigneeId: "dev", estimateHours, actualHours: 0, status: "todo", priority: "medium", queueOrder: 0, createdAt: "2026-11-01", blockedByItemIds: [] };
            const result = project({ today: dateAt(0), holidays: absence.holidays, overRemainderPct: 25, bufferDays: 1, people: [{ id: "dev", workDays, hoursPerDay, leaves: absence.leaves }], projects: [{ id: "p", startDate: dateAt(0), deadline: "2027-12-31" }], items: [item] });
            expect(result.items.item, `mask=${mask}, hours=${hoursPerDay}, effort=${estimateHours}, absence=${JSON.stringify(absence)}`).toMatchObject({ start: expectedDates[0], finish: expectedDates.at(-1), remainingHours: estimateHours, overEstimate: false });
          }
        }
      }
    }
  });
});

describe("remaining QA: role-correct workflow checks (domain only)", () => {
  it("developer fixes, resubmits, tester verifies, then finishes Ready for prod", () => {
    expect(finishTestingGate(["open"])).toEqual({ ok: true, clean: false });
    expect(transition("in_qa", { type: "qaFail" })).toEqual({ ok: true, status: "qa_failed" });
    expect(resubmitGate(["open"])).toMatchObject({ ok: false });
    expect(transition("qa_failed", { type: "startRework" })).toEqual({ ok: true, status: "in_progress" });
    expect(issueTransition("open", "fix", { isDev: true, isQa: false }, "QA test: corrected validation")).toEqual({ ok: true, status: "fixed" });
    expect(resubmitGate(["fixed"])).toEqual({ ok: true });
    expect(transition("in_progress", { type: "complete", qaReady: true })).toEqual({ ok: true, status: "ready_for_qa" });
    expect(transition("ready_for_qa", { type: "startQa" })).toEqual({ ok: true, status: "in_qa" });
    expect(finishTestingGate(["fixed"])).toMatchObject({ ok: false });
    expect(issueTransition("fixed", "verify", { isDev: false, isQa: true })).toEqual({ ok: true, status: "verified" });
    expect(finishTestingGate(["verified"])).toEqual({ ok: true, clean: true });
    expect(transition("in_qa", { type: "qaPass" })).toEqual({ ok: true, status: "ready_for_prod" });
  });

  it("a member with QA role cannot QA their own assigned work", () => {
    const memberQa = { id: "testuser1", roles: ["member", "qa"] };
    expect(canQaItem(memberQa, { assigneeId: "testuser1" })).toBe(false);
    expect(canQaItem(memberQa, { assigneeId: "testuser2" })).toBe(true);
  });

  it("the requested provider acknowledges and delivers; only the requester resolves", () => {
    const dep = { requesterId: "testuser2", providerId: "testuser1" };
    expect(dependencyTransition({ ...dep, status: "open" }, "acknowledge", "testuser1")).toEqual({ ok: true, status: "acknowledged" });
    expect(dependencyTransition({ ...dep, status: "acknowledged" }, "deliver", "testuser1")).toEqual({ ok: true, status: "delivered" });
    expect(dependencyTransition({ ...dep, status: "delivered" }, "resolve", "testuser1")).toMatchObject({ ok: false });
    expect(dependencyTransition({ ...dep, status: "delivered" }, "resolve", "testuser2")).toEqual({ ok: true, status: "resolved" });
  });
});

describe("remaining QA: simulated clock boundaries", () => {
  it.each([599, 600, 601, 1440])("caps a %i-minute run at 10 hours across IST midnight", (minutes) => {
    const start = new Date("2026-11-21T13:30:00Z"); // 19:00 IST
    const result = closeSegment({ startedAt: start, now: new Date(start.getTime() + minutes * 60000), cutoffHours: 10, tz: "Asia/Kolkata", pauseReason: "End of day" });
    expect(result.autoPaused).toBe(minutes > 600);
    expect(result.pieces.map((p) => p.workDate)).toEqual(["2026-11-21", "2026-11-22"]);
    expect(result.pieces.map((p) => p.durationMin)).toEqual([300, Math.min(minutes, 600) - 300]);
    expect(result.pieces.every((p) => p.needsReview === (minutes > 600))).toBe(true);
    expect(result.pieces.at(-1)?.pauseReason).toBe(minutes > 600 ? "Auto-paused" : "End of day");
  });

  it("locks on attempt five and unlocks exactly at the 15-minute boundary", () => {
    const now = new Date("2026-11-21T12:00:00Z");
    let state = { failedLogins: 0, lockedUntil: null as Date | null };
    for (let attempt = 1; attempt <= 5; attempt++) {
      state = recordFailedLogin(state, now);
      expect(isLocked(state, now)).toBe(attempt === 5);
    }
    expect(isLocked(state, new Date("2026-11-21T12:14:59.999Z"))).toBe(true);
    expect(isLocked(state, new Date("2026-11-21T12:15:00Z"))).toBe(false);
  });
});
