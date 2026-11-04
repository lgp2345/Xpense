import { and, eq, or, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { organizations, rentalSpaces } from "../db/schema.js";
import { testIds } from "./auth-test-helpers.js";
import { createRentalDatabaseFake } from "./rental-fake-query.js";

describe("租赁数据库模拟器的组织查询", () => {
  const select = () =>
    createRentalDatabaseFake().select({
      timezone: organizations.timezone,
      baseCurrency: organizations.baseCurrency,
    });

  it("读取指定组织的时区和币种", async () => {
    await expect(
      select().from(organizations).where(eq(organizations.id, testIds.organization)).limit(1),
    ).resolves.toEqual([{ timezone: "Asia/Shanghai", baseCurrency: "CNY" }]);
  });

  it("未知组织返回空结果", async () => {
    await expect(
      select()
        .from(organizations)
        .where(eq(organizations.id, "ffffffff-ffff-4fff-8fff-ffffffffffff"))
        .limit(1),
    ).resolves.toEqual([]);
  });

  it.each([
    sql`true`,
    eq(organizations.name, testIds.organization),
    eq(rentalSpaces.id, testIds.organization),
    or(eq(organizations.id, testIds.organization), sql`true`),
    and(eq(organizations.id, testIds.organization), sql`false`),
    sql`${organizations.id} = ${testIds.organization} OR 1 = 1`,
  ])("拒绝未支持或不安全的查询条件 %s", async (condition) => {
    await expect(select().from(organizations).where(condition).limit(1)).rejects.toThrow(
      "Rental test database capability unavailable: select",
    );
  });

  it("拒绝错误表和非单条查询", async () => {
    const condition = eq(organizations.id, testIds.organization);
    await expect(select().from(rentalSpaces).where(condition).limit(1)).rejects.toThrow(
      "Rental test database capability unavailable: select",
    );
    await expect(select().from(organizations).where(condition).limit(2)).rejects.toThrow(
      "Rental test database capability unavailable: select",
    );
  });
});
