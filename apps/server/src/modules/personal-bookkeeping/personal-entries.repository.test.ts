import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it, vi } from "vitest";
import type { AppDb } from "../../db/db.module.js";
import { PersonalEntriesRepository } from "./personal-entries.repository.js";

it("returns full total for an empty late page using a single scoped snapshot", async () => {
  const execute = vi.fn().mockResolvedValue([{ items: [], total: 42, originalValid: true }]);
  const result = await new PersonalEntriesRepository({ execute } as unknown as AppDb).list(
    "user-a",
    { page: 5, pageSize: 20, dateFrom: "2026-01-01" },
  );
  expect(result).toEqual({ items: [], total: 42, page: 5, pageSize: 20 });
  const call = execute.mock.calls[0];
  if (!call) throw new Error("Expected SQL execution");
  const query = new PgDialect().sqlToQuery(call[0]);
  expect(query.params).toContain("user-a");
  expect(query.params).toContain("2026-01-01");
  expect(query.sql).toContain("WITH filtered");
  expect(query.sql).toContain("deleted_at IS NULL");
  expect(execute).toHaveBeenCalledTimes(1);
});
