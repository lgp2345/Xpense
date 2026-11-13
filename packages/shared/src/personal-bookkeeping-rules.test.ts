import { describe, expect, it } from "vitest";
import {
  isPersonalCalendarDate,
  isPersonalCategoryForKind,
  parsePersonalAmount,
  personalMonthBounds,
  personalToday,
} from "./personal-bookkeeping-rules.js";

describe("personal money", () => {
  it.each([
    ["0.01", 1],
    ["12.30", 1230],
    ["90071992547409.91", Number.MAX_SAFE_INTEGER],
  ])("parses %s exactly", (text, result) => expect(parsePersonalAmount(text)).toBe(result));
  it.each([
    "0",
    "-1",
    "1.001",
    "1e3",
    "",
    "90071992547409.92",
    "Infinity",
    ".",
    "1,000",
  ])("rejects %s", (text) => expect(() => parsePersonalAmount(text)).toThrow(RangeError));
});
describe("personal calendar", () => {
  it.each(["2028-02-29", "0001-01-01", "9999-12-31"])("accepts %s", (value) =>
    expect(isPersonalCalendarDate(value)).toBe(true));
  it.each([
    "2026-02-29",
    "0000-01-01",
    "2026-04-31",
    "2026-1-01",
    "2026-13-01",
  ])("rejects %s", (value) => expect(isPersonalCalendarDate(value)).toBe(false));
  it("uses inclusive month bounds", () => {
    expect(personalMonthBounds("2026-12")).toEqual({
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
    });
    expect(personalMonthBounds("2028-02").dateTo).toBe("2028-02-29");
    expect(() => personalMonthBounds("2026-13")).toThrow(RangeError);
  });
  it("uses Shanghai dates", () =>
    expect(personalToday(new Date("2026-11-04T16:30:00Z"))).toBe("2026-11-05"));
  it("restricts categories by kind including refunds", () => {
    expect(isPersonalCategoryForKind("expense", "salary")).toBe(false);
    expect(isPersonalCategoryForKind("refund", "salary")).toBe(false);
    expect(isPersonalCategoryForKind("refund", "food")).toBe(true);
  });
});
