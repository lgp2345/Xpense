import { expect, it } from "vitest";
import { basicLayout, layoutSchema } from "./template.js";

it("拒绝缺失和隐藏必填项、位置重叠及注入样例数据", () => {
  expect(layoutSchema.safeParse(basicLayout).success).toBe(true);
  for (const key of ["receiptNumber", "paidMinor"]) {
    expect(
      layoutSchema.safeParse({
        ...basicLayout,
        fields: basicLayout.fields.filter((f) => f.key !== key),
      }).success,
    ).toBe(false);
    expect(
      layoutSchema.safeParse({
        ...basicLayout,
        fields: basicLayout.fields.map((f) => ({ ...f, hideIfMissing: f.key === key })),
      }).success,
    ).toBe(false);
  }
  expect(
    layoutSchema.safeParse({
      ...basicLayout,
      fields: basicLayout.fields.map((f) => ({ ...f, row: 1 })),
    }).success,
  ).toBe(false);
  expect(layoutSchema.safeParse({ ...basicLayout, sample: {} }).success).toBe(false);
});
