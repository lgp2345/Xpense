import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { aiUsageDays } from "../../db/schema/ai-usage-summary.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { quotaFixture } from "./quota.test-fixture.js";
import { billingTestUrl, open, platform } from "./subscription.test-fixture.js";

afterEach(() => {
  vi.useRealTimers();
});
it.skipIf(!billingTestUrl)(
  "组织可改本人，平台降额不清除长期和临时设置，旧约调额止于新约",
  async () => {
    if (!billingTestUrl) throw Error("缺少隔离测试库");
    await withRentalPostgres(billingTestUrl, async (pg) => {
      await pg.applyMigrations();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2027-03-16T10:00:00Z"));
      const { auth, organizationId, quotas, txs, periodId, subscriptions, orders } =
        await quotaFixture(pg.db);
      const userId = auth.userId;
      const change = {
        userId,
        requestId: randomUUID(),
        expectedVersion: 0,
        periodId,
        duration: "longTerm" as const,
        keepTemporary: true,
        limit: "800000",
      };
      const get = () => txs.run((tx) => quotas.get(tx, organizationId, userId, periodId));
      await expect(quotas.update({ ...auth, isSuperAdmin: false }, change)).rejects.toMatchObject({
        status: 403,
      });
      await expect(quotas.update(auth, { ...change, userId: randomUUID() })).rejects.toMatchObject({
        status: 404,
      });
      const first = await quotas.update(auth, change);
      expect(await quotas.update(auth, change)).toEqual(first);
      await expect(
        quotas.update(auth, { ...change, requestId: randomUUID() }),
      ).rejects.toMatchObject({ status: 409 });
      await quotas.update(auth, {
        ...change,
        requestId: randomUUID(),
        duration: "temporary",
        expectedVersion: 1,
        limit: "1000000",
      });
      await pg.db.insert(aiUsageDays).values({
        organizationId,
        userId,
        periodId,
        localDate: "2027-03-16",
        tokens: 800000n,
        messages: 1,
        calls: 2,
        scope: "personal",
      });
      await quotas.platformChange(platform, {
        organizationId,
        userId,
        requestId: randomUUID(),
        expectedVersion: 1,
        limit: "500000",
      });
      expect(await get()).toMatchObject({
        platformCap: "500000",
        effective: "500000",
        temporary: "1000000",
        longTerm: "800000",
        personalRemaining: "0",
      });
      await expect(
        quotas.update(auth, { ...change, expectedVersion: 3, requestId: randomUUID() }),
      ).rejects.toMatchObject({ status: 400 });
      await quotas.platformChange(platform, {
        organizationId,
        userId,
        requestId: randomUUID(),
        expectedVersion: 2,
        limit: null,
      });
      expect((await get()).effective).toBe("1000000");
      await quotas.update(auth, {
        ...change,
        keepTemporary: false,
        expectedVersion: 4,
        requestId: randomUUID(),
      });
      expect(await get()).toMatchObject({ temporary: null, effective: "800000" });
      const targets = await quotas.targets(auth, {
        page: 1,
        pageSize: 10,
        action: "update",
        userId,
      });
      expect(targets.items).toEqual([{ userId, username: "operator", version: 5, periodId }]);
      await subscriptions.purchase(platform, {
        ...open,
        mode: "renew",
        requestId: randomUUID(),
        expectedVersion: 3,
        startLocalDate: "2027-06-15",
        monthTokens: "12000000",
      });
      for (const [i, timing] of (["immediate", "next", "current"] as const).entries()) {
        await quotas.platformChange(platform, {
          organizationId,
          requestId: randomUUID(),
          expectedVersion: 4 + i,
          timing,
          monthTokens: String(i),
        });
      }
      expect(await get()).toMatchObject({ orgLimit: "2", orgUsed: "800000", orgRemaining: "0" });
      const view = (day: string) => txs.run((tx) => orders.read(tx, organizationId, new Date(day)));
      expect((await view("2027-05-15")).monthTokens).toBe("1");
      expect((await view("2027-06-15")).monthTokens).toBe("12000000");
    });
  },
  30000,
);
