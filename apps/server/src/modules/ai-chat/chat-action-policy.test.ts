import { expect, it } from "vitest";
import { computeTarget } from "./chat-amount-target.js";

it("预览时转绝对金额，百分比和倍数按分四舍五入", () => {
  expect(computeTarget({ baseMinor: 150000, mode: "delta", value: 10000 })).toBe(160000);
  expect(computeTarget({ baseMinor: 101, mode: "percent", value: 50 })).toBe(152);
  expect(computeTarget({ baseMinor: 101, mode: "factor", value: 1.5 })).toBe(152);
  expect(() => computeTarget({ baseMinor: 1, mode: "delta", value: -2 })).toThrow();
  expect(() =>
    computeTarget({ baseMinor: Number.MAX_SAFE_INTEGER, mode: "factor", value: 2 }),
  ).toThrow();
});
