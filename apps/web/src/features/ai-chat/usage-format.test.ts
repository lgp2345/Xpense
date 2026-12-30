import { expect, it } from "vitest";
import { usagePercent } from "./usage-format";

it("保留超过100%的真实消耗与精确大整数，缺少分母不造数", () => {
  expect(usagePercent("800000", "500000")).toBe("160%");
  expect(usagePercent("1", "0")).toBeNull();
  expect(usagePercent("0", null)).toBeNull();
  expect(usagePercent("0", "1200")).toBe("0%");
  expect(usagePercent("111111111111111111", "333333333333333333")).toBe("33.33%");
});
