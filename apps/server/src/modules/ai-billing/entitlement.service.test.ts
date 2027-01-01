import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { organizations, users } from "../../db/schema/identity.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { EntitlementRepository } from "./entitlement.repository.js";
import { EntitlementService } from "./entitlement.service.js";
import {
  billingServices,
  billingTestUrl,
  open,
  platform,
  setupBilling,
} from "./subscription.test-fixture.js";

afterEach(() => {
  vi.useRealTimers();
});
it.skipIf(!billingTestUrl)(
  "组织重新启用后保留暂停，服务到期优先于暂停，身份停用禁止发送",
  async () => {
    if (!billingTestUrl) throw Error("缺少测试库");
    await withRentalPostgres(billingTestUrl, async (pg) => {
      await pg.applyMigrations();
      await setupBilling(pg.db);
      const { orders, subscriptions, txs } = billingServices(pg.db);
      const entitlement = new EntitlementService(new EntitlementRepository(), orders);
      const org = {
        ...platform,
        accessScope: "organization" as const,
        organizationId: open.organizationId,
      };
      const resolve = (at = new Date()) =>
        txs.run((tx) => entitlement.resolve(tx, org, "personal", at));
      const admit = () => txs.run((tx) => entitlement.admit(tx, org, "personal"));
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2027-06-10T10:00:00Z"));
      expect((await resolve()).status).toBe("unopened");
      await expect(admit()).rejects.toMatchObject({ status: 403 });
      const active = await subscriptions.purchase(platform, { ...open, monthTokens: "0" });
      expect((await admit()).periodId).toBe(active.periodId);
      expect((await resolve()).remainingDays).toBe(5);
      await subscriptions.changeStatus(
        platform,
        {
          organizationId: org.organizationId,
          expectedVersion: 1,
          requestId: "pause",
          reason: "核对服务",
        },
        "pause",
      );
      await pg.db
        .update(organizations)
        .set({ status: "disabled" })
        .where(eq(organizations.id, org.organizationId));
      await expect(resolve()).rejects.toMatchObject({ status: 403 });
      await pg.db
        .update(organizations)
        .set({ status: "active" })
        .where(eq(organizations.id, org.organizationId));
      expect((await resolve()).status).toBe("paused");
      await expect(admit()).rejects.toMatchObject({ status: 403 });
      expect((await resolve(new Date("2027-06-14T16:00:00Z"))).status).toBe("expired");
      await subscriptions.changeStatus(
        platform,
        { organizationId: org.organizationId, expectedVersion: 2, requestId: "resume" },
        "resume",
      );
      expect((await admit()).periodId).toBe(active.periodId);
      await pg.db.update(users).set({ isSuperAdmin: false }).where(eq(users.id, org.userId));
      await expect(resolve()).rejects.toMatchObject({ status: 403 });
    });
  },
  30000,
);
