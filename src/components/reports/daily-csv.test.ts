import { describe, it, expect } from "vitest";
import { dailyCsv as toCsv } from "./daily-csv";

describe("Daily report CSV (BUG-42)", () => {
  it("neutralises cells that start like a spreadsheet formula", () => {
    const csv = toCsv({
      date: "2026-11-21",
      user: { name: "@admin" },
      segments: [{ projectCode: "QA", title: '=HYPERLINK("https://evil.example","click")', kind: "dev", startedAt: "2026-11-21T04:00:00.000Z", endedAt: "2026-11-21T04:30:00.000Z", durationMin: 30, pauseReason: "+1" }],
    } as never);
    const row = csv.split("\n")[1];
    expect(row).toContain(`"'=HYPERLINK(""https://evil.example"",""click"")"`);
    expect(row).toContain(`"'@admin"`);
    expect(row).toContain(`"'+1"`);
    expect(row).toContain(`"30"`);
  });
});
