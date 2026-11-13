import { expect, it } from "vitest";
import { normalizePersonalBookkeepingSearch } from "./personal-bookkeeping-search";

const now = new Date("2026-11-04T16:30:00Z");
it("defaults to Shanghai month and repairs malformed URL values", () => {
  expect(
    normalizePersonalBookkeepingSearch({ summaryMonth: "bad", page: -1, kind: "bad" }, now),
  ).toMatchObject({
    summaryMonth: "2026-11",
    dateFrom: "2026-11-01",
    dateTo: "2026-11-30",
    page: 1,
  });
});
it("keeps independent list range and resets incompatible categories", () => {
  expect(
    normalizePersonalBookkeepingSearch(
      {
        summaryMonth: "2026-11",
        dateFrom: "2026-01-01",
        dateTo: "2026-12-31",
        kind: "income",
        categoryKey: "food",
      },
      now,
    ),
  ).toMatchObject({ dateFrom: "2026-01-01", dateTo: "2026-12-31", categoryKey: undefined });
});
it("allows explicit unlimited range for refund history", () => {
  expect(
    normalizePersonalBookkeepingSearch(
      { dateFrom: "", dateTo: "", originalEntryId: "11111111-1111-4111-8111-111111111111" },
      now,
    ),
  ).toMatchObject({ dateFrom: "", dateTo: "" });
});
