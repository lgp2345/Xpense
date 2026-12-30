import { describe, expect, it } from "vitest";
import { buildPeriods, localDateAt } from "./period.rules.js";

const terms = { anchorDay: 31, startLocalDate: "2027-01-31", timezone: "Asia/Shanghai", months: 3 };
describe("按组织时区生成连续账期", () => {
  it("短月不漂移", () => {
    const windows = buildPeriods(terms);
    expect(windows.map((w) => w.localEnd)).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(windows[0]?.startAt.toISOString()).toBe("2027-01-30T16:00:00.000Z");
    expect(windows[0]?.endAt).toEqual(windows[1]?.startAt);
    expect(buildPeriods({ ...terms, startLocalDate: "2028-01-31" })[0]?.localEnd).toBe(
      "2028-02-29",
    );
    expect(buildPeriods({ ...terms, startLocalDate: "2028-02-29" })[0]?.localEnd).toBe(
      "2028-03-31",
    );
  });
  it("夏令时按当地日界划分", () => {
    const timezone = "America/New_York";
    const [first] = buildPeriods({
      ...terms,
      timezone,
      anchorDay: 1,
      startLocalDate: "2027-03-01",
    });
    expect(first?.startAt.toISOString()).toBe("2027-03-01T05:00:00.000Z");
    expect(first?.endAt.toISOString()).toBe("2027-04-01T04:00:00.000Z");
    expect(localDateAt(new Date("2027-04-01T03:59:59Z"), timezone)).toBe("2027-03-31");
  });
});
