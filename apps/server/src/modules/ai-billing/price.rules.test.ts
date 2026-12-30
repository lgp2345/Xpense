import { expect, it } from "vitest";
import { matchRate, priceSchema } from "./price.rules.js";

const base = {
  provider: "api.deepseek.com",
  model: "test",
  effectiveAt: "2027-01-01T00:00:00Z",
  timeZone: "Asia/Shanghai",
  rateHit: "0",
  rateMiss: "2",
  rateOutput: "8",
};
const peak = {
  weekday: 7,
  start: "23:00",
  end: "01:00",
  rateHit: "1",
  rateMiss: "3",
  rateOutput: "9",
};
it("跨周使用模型时区，结束不包含", () => {
  const p = priceSchema.parse({ ...base, windows: [peak] });
  expect(matchRate(p, new Date("2027-01-03T16:59:00Z")).rateHit).toBe("1");
  expect(matchRate(p, new Date("2027-01-03T17:00:00Z")).rateHit).toBe("0");
  expect(
    priceSchema.safeParse({ ...p, windows: [peak, { ...peak, weekday: 1, start: "00:10" }] })
      .success,
  ).toBe(false);
});
