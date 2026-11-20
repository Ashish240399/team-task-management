import { describe, it, expect } from "vitest";
import { toCsv } from "./csv";

describe("toCsv (RPT-8)", () => {
  it("quotes cells and escapes quotes", () => {
    expect(toCsv([["a", 'say "hi"'], [1, null]])).toBe('"a","say ""hi"""\n"1",""');
  });
  it("neutralises spreadsheet formulas", () => {
    expect(toCsv([["=SUM(A1)", "+1", "-x", "@me"]])).toBe(`"'=SUM(A1)","'+1","'-x","'@me"`);
  });
  it("keeps negative numbers as numbers", () => {
    expect(toCsv([[-5]])).toBe('"-5"');
  });
});
