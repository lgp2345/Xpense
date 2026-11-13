import { expect, it } from "vitest";
import { createPersonalEntrySchema, updatePersonalEntrySchema } from "./personal-entry.dto.js";
import { listPersonalEntriesSchema, personalMonthSchema } from "./personal-entry-query.dto.js";

const valid = { kind: "expense", categoryKey: "food", amountMinor: 1, occurredOn: "2028-02-29" };
it("normalizes notes and rejects illegal money, date, category and forged ownership", () => {
  expect(createPersonalEntrySchema.parse({ ...valid, note: "  " }).note).toBeNull();
  for (const extra of [
    { userId: "other" },
    { amountMinor: 0 },
    { amountMinor: 1.5 },
    { amountMinor: Number.MAX_SAFE_INTEGER + 1 },
    { occurredOn: "2026-02-29" },
    { categoryKey: "salary" },
    { note: "a".repeat(501) },
  ])
    expect(createPersonalEntrySchema.safeParse({ ...valid, ...extra }).success).toBe(false);
});
it("refund creation needs original ID, update forbids rebinding and client category", () => {
  const refund = {
    kind: "refund",
    originalEntryId: "11111111-1111-4111-8111-111111111111",
    amountMinor: 1,
    occurredOn: "2026-11-01",
  };
  expect(createPersonalEntrySchema.safeParse(refund).success).toBe(true);
  expect(createPersonalEntrySchema.safeParse({ ...refund, categoryKey: "food" }).success).toBe(
    false,
  );
  expect(
    updatePersonalEntrySchema.safeParse({ ...refund, id: refund.originalEntryId }).success,
  ).toBe(false);
});
it("validates inclusive range, pagination and month", () => {
  expect(listPersonalEntriesSchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  expect(
    listPersonalEntriesSchema.safeParse({ dateFrom: "2026-12-01", dateTo: "2026-11-01" }).success,
  ).toBe(false);
  expect(listPersonalEntriesSchema.safeParse({ pageSize: "101" }).success).toBe(false);
  expect(personalMonthSchema.safeParse({ month: "2026-13" }).success).toBe(false);
});
it("accepts an exact private entry lookup for reopening refund editors", () => {
  expect(
    listPersonalEntriesSchema.safeParse({ id: "11111111-1111-4111-8111-111111111111" }).success,
  ).toBe(true);
  expect(listPersonalEntriesSchema.safeParse({ id: "invalid" }).success).toBe(false);
});
