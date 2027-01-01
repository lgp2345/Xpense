import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { aiPaymentEvents, aiRevenueDays } from "../../db/schema/ai-payment.js";
import { aiSubscriptions } from "../../db/schema/ai-subscription.js";
import { auditLogs } from "../../db/schema/identity.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import {
  billingServices,
  billingTestUrl,
  open,
  platform,
  setupBilling,
} from "./subscription.test-fixture.js";

afterEach(() => vi.useRealTimers());
it.skipIf(!billingTestUrl)(
  "4 月收款，6 月才换约；并发开通和审计失败都不能留下重复记录",
  async () => {
    if (!billingTestUrl) throw Error("缺少测试库");
    await withRentalPostgres(billingTestUrl, async (pg) => {
      await pg.applyMigrations();
      await setupBilling(pg.db);
      const { subscriptions, audit, orders, txs, payments } = billingServices(pg.db);
      const second = billingServices((await pg.connect()).db);
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2027-03-15T05:00:00Z"));
      const created = await Promise.allSettled([
        subscriptions.purchase(platform, open),
        second.subscriptions.purchase(platform, { ...open, requestId: randomUUID() }),
      ]);
      expect(created.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await pg.db.select().from(aiRevenueDays)).toHaveLength(92);
      vi.setSystemTime(new Date("2027-04-20T05:00:00Z"));
      const renew = {
        ...open,
        requestId: randomUUID(),
        expectedVersion: 1,
        mode: "renew" as const,
        startLocalDate: "2027-06-15",
        monthTokens: "12000000",
        rentFen: "19900",
        paidOn: "2027-04-20",
      };
      const result = await subscriptions.purchase(platform, renew);
      expect(result).toMatchObject({
        start: "2027-06-15",
        end: "2027-09-15",
        monthTokens: "5000000",
        expiresOn: "2027-09-15",
      });
      expect(await subscriptions.purchase(platform, renew)).toEqual(result);
      await expect(
        subscriptions.purchase(platform, { ...renew, paidFen: "1" }),
      ).rejects.toMatchObject({ status: 409 });
      const april = await pg.db
        .select()
        .from(aiPaymentEvents)
        .where(eq(aiPaymentEvents.businessDate, renew.paidOn));
      const view = (day: string) =>
        txs.run((tx) => orders.read(tx, open.organizationId, new Date(day)));
      const may = await view("2027-05-20"),
        june = await view("2027-06-15");
      expect([april.length, may.monthTokens, june.monthTokens, june.rentFen]).toEqual([
        1,
        "5000000",
        "12000000",
        "19900",
      ]);
      expect(await txs.run((tx) => payments.cash(tx, "2027-04-01", "2027-05-01"))).toEqual({
        paidFen: 27000n,
        refundFen: 0n,
      });
      const before = await pg.db.select().from(aiSubscriptions);
      vi.spyOn(audit, "appendRequired").mockRejectedValueOnce(Error("审计失败"));
      await expect(
        subscriptions.purchase(platform, {
          ...renew,
          requestId: randomUUID(),
          expectedVersion: 2,
          startLocalDate: "2027-09-15",
        }),
      ).rejects.toThrow("审计失败");
      expect(await pg.db.select().from(aiSubscriptions)).toEqual(before);
      expect(await pg.db.select().from(aiPaymentEvents)).toHaveLength(2);
      expect((await pg.db.select().from(auditLogs)).map((log) => log.organizationId)).toEqual([
        null,
        null,
      ]);
      vi.setSystemTime(new Date("2027-09-20T05:00:00Z"));
      const renewed = await subscriptions.purchase(platform, {
        ...renew,
        months: 1,
        paidFen: "19900",
        requestId: randomUUID(),
        expectedVersion: 2,
        startLocalDate: "2027-09-20",
      });
      expect(renewed.expiresOn).toBe("2027-10-20");
    });
  },
  30000,
);
