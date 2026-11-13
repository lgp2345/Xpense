import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { SessionAuthContext } from "../common/auth/session-auth-context.js";
import { PersonalEntriesRepository } from "../modules/personal-bookkeeping/personal-entries.repository.js";
import { PersonalEntriesService } from "../modules/personal-bookkeeping/personal-entries.service.js";
import { PersonalStatisticsRepository } from "../modules/personal-bookkeeping/personal-statistics.repository.js";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";
import { DatabaseTransactionService } from "./database-transaction.service.js";
import type { AppDb } from "./db.module.js";

const url = rentalTestDatabaseUrl(process.env);
const make = (db: AppDb) =>
  new PersonalEntriesService(new PersonalEntriesRepository(db), new DatabaseTransactionService(db));
describe.skipIf(!url)("personal bookkeeping PostgreSQL", () => {
  it("upgrades history, enforces constraints and keeps cross-month refunds private", async () => {
    if (!url) throw new Error("缺少隔离库配置");
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations("20261026055429_remove_bookkeeping");
      const userId = randomUUID();
      const other = randomUUID();
      await pg.client`INSERT INTO users (id,username,password_hash) VALUES (${userId},'personal-a','unused'),(${other},'personal-b','unused')`;
      const organizationId = randomUUID(),
        propertyId = randomUUID();
      await pg.client`INSERT INTO organizations (id,name,created_by_user_id) VALUES (${organizationId},'保留组织',${userId})`;
      await pg.client`INSERT INTO rental_properties (id,organization_id,name,type,country_code,address_line,created_by_user_id,updated_by_user_id) VALUES (${propertyId},${organizationId},'保留房产','residential_unit','CN','测试地址',${userId},${userId})`;
      await pg.applyMigrations();
      const service = make(pg.db),
        auth = { userId } as SessionAuthContext;
      const original = await service.create(auth, {
        kind: "expense",
        categoryKey: "shopping",
        amountMinor: 50000,
        occurredOn: "2026-10-01",
      });
      await service.create(auth, {
        kind: "refund",
        originalEntryId: original.id,
        amountMinor: 20000,
        occurredOn: "2026-11-01",
      });
      const second = await service.create(auth, {
        kind: "refund",
        originalEntryId: original.id,
        amountMinor: 30000,
        occurredOn: "2026-11-02",
      });
      await expect(
        service.create(auth, {
          kind: "refund",
          originalEntryId: original.id,
          amountMinor: 1,
          occurredOn: "2026-11-03",
        }),
      ).rejects.toThrow();
      const stats = new PersonalStatisticsRepository(pg.db);
      expect(await stats.monthly(userId, "2026-11")).toMatchObject({
        incomeMinor: 0,
        expenseMinor: 0,
        refundMinor: 50000,
        netExpenseMinor: -50000,
        netMinor: 50000,
      });
      expect(await stats.monthly(userId, "2026-10")).toMatchObject({
        expenseMinor: 50000,
        refundMinor: 0,
      });
      expect(await pg.client`SELECT id,name FROM rental_properties WHERE id=${propertyId}`).toEqual(
        [{ id: propertyId, name: "保留房产" }],
      );
      const repo = new PersonalEntriesRepository(pg.db);
      expect((await repo.list(userId, { page: 2, pageSize: 1 })).total).toBe(3);
      expect((await repo.list(userId, { page: 100, pageSize: 20 })).items).toEqual([]);
      expect((await repo.list(other, { page: 1, pageSize: 20 })).total).toBe(0);
      await expect(
        service.delete({ userId: other } as SessionAuthContext, { id: original.id }),
      ).rejects.toThrow("记录不存在");
      await service.delete(auth, { id: second.id });
      expect(
        (await repo.list(userId, { kind: "expense", page: 1, pageSize: 20 })).items[0],
      ).toMatchObject({ refundedMinor: 20000, refundableMinor: 30000 });
      await expect(service.delete(auth, { id: original.id })).rejects.toThrow();
      await expect(
        pg.client`INSERT INTO personal_entries (user_id,kind,amount_minor,category_key,occurred_on) VALUES (${userId},'expense',0,'food','2026-11-01')`,
      ).rejects.toThrow();
    });
  });
  it("serializes two refund writers against the same original", async () => {
    if (!url) throw new Error("缺少隔离库配置");
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations();
      const userId = randomUUID();
      await pg.client`INSERT INTO users (id,username,password_hash) VALUES (${userId},'race','unused')`;
      const auth = { userId } as SessionAuthContext,
        first = make(pg.db),
        other = make((await pg.connect()).db);
      const original = await first.create(auth, {
        kind: "expense",
        categoryKey: "food",
        amountMinor: 50000,
        occurredOn: "2026-10-01",
      });
      const input = {
        kind: "refund" as const,
        originalEntryId: original.id,
        amountMinor: 30000,
        occurredOn: "2026-11-01",
      };
      const results = await Promise.allSettled([
        first.create(auth, input),
        other.create(auth, input),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(
        (
          await new PersonalEntriesRepository(pg.db).list(userId, {
            kind: "expense",
            page: 1,
            pageSize: 20,
          })
        ).items[0],
      ).toMatchObject({ refundedMinor: 30000, refundableMinor: 20000 });
    });
  });
});

describe.skipIf(!url)("personal refund concurrent original edits", () => {
  it.each([
    "reduce",
    "delete",
    "kind",
    "category",
  ] as const)("keeps invariants during %s", async (action) => {
    if (!url) throw new Error("缺少隔离库配置");
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations();
      const userId = randomUUID();
      await pg.client`INSERT INTO users (id,username,password_hash) VALUES (${userId},'race-original','unused')`;
      const auth = { userId } as SessionAuthContext,
        first = make(pg.db),
        other = make((await pg.connect()).db);
      const original = await first.create(auth, {
        kind: "expense",
        categoryKey: "food",
        amountMinor: 50000,
        occurredOn: "2026-11-01",
      });
      const change = () =>
        action === "delete"
          ? other.delete(auth, { id: original.id })
          : other.update(auth, {
              id: original.id,
              kind: action === "kind" ? "income" : "expense",
              categoryKey:
                action === "kind" ? "salary" : action === "category" ? "shopping" : "food",
              amountMinor: action === "reduce" ? 20000 : 50000,
              occurredOn: "2026-11-01",
            });
      const outcomes = await Promise.allSettled([
        first.create(auth, {
          kind: "refund",
          originalEntryId: original.id,
          amountMinor: 30000,
          occurredOn: "2026-11-02",
        }),
        change(),
      ]);
      expect(outcomes.some((r) => r.status === "fulfilled")).toBe(true);
      const list = await new PersonalEntriesRepository(pg.db).list(userId, {
        page: 1,
        pageSize: 100,
      });
      for (const refund of list.items.filter((r) => r.kind === "refund")) {
        const expense = list.items.find((r) => r.id === refund.originalEntryId);
        expect(expense?.kind).toBe("expense");
        expect(expense?.categoryKey).toBe(refund.categoryKey);
        expect(expense?.refundedMinor).toBeLessThanOrEqual(expense?.amountMinor ?? 0);
      }
    });
  });
});
