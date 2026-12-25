import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it, vi } from "vitest";
import { PrintRepository } from "./print.repository.js";

it("房产校验同时限制组织、房产与删除状态", async () => {
  const where = vi.fn(() => ({ limit: () => [] }));
  const tx = { select: () => ({ from: () => ({ where }) }) };
  await expect(new PrintRepository().property(tx as never, "org", "house")).rejects.toThrow(
    "房产不存在",
  );
  const sql = new PgDialect().sqlToQuery((where.mock.calls as unknown[][])[0]?.[0] as never);
  expect(sql.params).toEqual(["org", "house"]);
  expect(sql.sql).toContain('"deleted_at" is null');
});
