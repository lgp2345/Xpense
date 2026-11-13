import { expect, it } from "vitest";
import { personalEntryFormSchema, personalRefundFormSchema } from "./personal-entry-form-schema";

const input = {
  kind: "expense",
  categoryKey: "food",
  amount: "0.01",
  occurredOn: "2026-11-01",
  note: "",
};
it("validates text amounts and kind/category combinations", () => {
  expect(personalEntryFormSchema.safeParse(input).success).toBe(true);
  for (const patch of [
    { amount: "1.001" },
    { amount: "0" },
    { categoryKey: "salary" },
    { occurredOn: "2026-02-29" },
    { note: "x".repeat(501) },
  ])
    expect(personalEntryFormSchema.safeParse({ ...input, ...patch }).success).toBe(false);
});
it("refund form only accepts a positive amount and valid date", () => {
  expect(
    personalRefundFormSchema.safeParse({ amount: "0.01", occurredOn: "2028-02-29", note: "" })
      .success,
  ).toBe(true);
  expect(
    personalRefundFormSchema.safeParse({ amount: "-1", occurredOn: "2026-02-29", note: "" })
      .success,
  ).toBe(false);
});
