import { expect, it } from "vitest";
import { amountText, amountUpper, currencyUnit } from "./amounts.js";

it("分组金额不丢失最小单位", () => {
  expect([0, -1230, Number.MAX_SAFE_INTEGER].map(amountText)).toEqual([
    "0.00",
    "-12.30",
    "90,071,992,547,409.91",
  ]);
  expect(amountText(null)).toBe("—");
});
it.each([
  [0, "零元整"],
  [1, "零元壹分"],
  [101, "壹元零壹分"],
  [1010, "壹拾元壹角整"],
  [-1230, "负壹拾贰元叁角整"],
  [10001000105, "壹亿零壹万零壹元零伍分"],
  [100000000000001, "壹万亿元零壹分"],
] as const)("大写金额 %s", (minor, upper) => {
  expect(amountUpper(minor, "CNY")).toBe(upper);
});
it("币种标签保留未知代码，外币不写人民币大写", () => {
  expect(["CNY", "USD", "ABC"].map(currencyUnit)).toEqual(["元", "美元", "ABC"]);
  expect(amountUpper(100, "USD")).toBe("—");
  expect(amountUpper(100, "ABC")).toBe("—");
});
