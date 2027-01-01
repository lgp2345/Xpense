import { expect, it } from "vitest";
import { margin } from "./report.rules.js";

it("平台成本只减一次，8 位成本聚合后舍入，零收入不计算比率", () => {
  expect(margin("10000", "12", "3")).toEqual({ margin: "85.00", marginRate: "85.00" });
  expect(margin("10000", "14", "3").margin).toBe("83.00");
  expect(margin("0", "0.004", "0.001")).toEqual({ margin: "-0.01", marginRate: null });
});
