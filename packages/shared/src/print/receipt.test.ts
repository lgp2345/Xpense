import { expect, it } from "vitest";
import { formatReceiptField } from "./receipt.js";

const data = { currencyCode: "CNY", dueMinor: 0, room: null };
it("绑定键独立于标签，零金额不隐藏", () => {
  expect(formatReceiptField(data, { key: "dueMinor", label: "应收", hideIfMissing: true })).toBe(
    "应收：¥0.00",
  );
  expect(
    formatReceiptField(data, { key: "dueMinor", label: "总额", prefix: "(", suffix: ")" }),
  ).toBe("总额：(¥0.00)");
});
it("缺值保留标签或隐藏整项", () => {
  expect(formatReceiptField(data, { key: "room", label: "房号" })).toBe("房号：");
  expect(formatReceiptField(data, { key: "room", label: "房号", hideIfMissing: true })).toBe("");
});
