import { getTableConfig } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";
import { personalEntries } from "./schema/personal-bookkeeping.js";

it("stores private entries without organization/account coupling and enforces financial constraints", () => {
  const config = getTableConfig(personalEntries);
  expect(config.name).toBe("personal_entries");
  expect(config.columns.map((c) => c.name)).not.toContain("organization_id");
  expect(config.checks.map((c) => c.name)).toEqual(
    expect.arrayContaining([
      "personal_entries_amount_check",
      "personal_entries_kind_category_check",
      "personal_entries_refund_check",
    ]),
  );
  expect(config.foreignKeys).toHaveLength(2);
  expect(config.indexes).toHaveLength(3);
});
