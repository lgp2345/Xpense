import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { buildPeriods } from "../modules/ai-billing/period.rules.js";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";
import { aiPaymentEvents } from "./schema/ai-payment.js";
import { aiQuotaRules } from "./schema/ai-quota.js";
import { aiCommands, aiPeriods, aiSubscriptions } from "./schema/ai-subscription.js";
import { organizations, users } from "./schema/identity.js";

const url = rentalTestDatabaseUrl({ ...process.env, DATABASE_URL: undefined });
it.skipIf(!url).each([true, false])(
  "首次开通不能重复，迁移旧组织 %s",
  async (legacy) => {
    if (!url) throw new Error("缺少隔离测试库");
    await withRentalPostgres(url, async (pg) => {
      const actorId = randomUUID(),
        organizationId = randomUUID(),
        another = randomUUID();
      await pg.applyMigrations(legacy ? "20261213045251_chat_trace" : false);
      await pg.db
        .insert(users)
        .values({ id: actorId, username: "billing", passwordHash: "unused" });
      await pg.db
        .insert(organizations)
        .values(
          [organizationId, another].map((id) => ({ id, createdByUserId: actorId, name: id })),
        );
      if (legacy) await pg.applyMigrations();
      expect(await pg.db.select().from(aiSubscriptions)).toHaveLength(0);
      const window = buildPeriods({
        anchorDay: 31,
        timezone: "Asia/Shanghai",
        startLocalDate: "2027-01-31",
        months: 1,
      })[0];
      if (!window) throw new Error("缺少账期");
      const subscriptionId = randomUUID();
      const terms = { ...window, organizationId, anchorDay: 31, monthTokens: 100n };
      await pg.db.insert(aiSubscriptions).values({
        ...terms,
        id: subscriptionId,
        actorId,
        months: 1,
        rentFen: 100n,
        dueFen: 100n,
        effectiveEnd: window.endAt,
      });
      const period = { ...terms, subscriptionId, baseTokens: 100n };
      await pg.db.insert(aiPeriods).values(period);
      const request = { actorId, action: "open", requestId: randomUUID(), payload: {} };
      await pg.db.insert(aiCommands).values(request);
      await expect(pg.db.insert(aiPeriods).values(period)).rejects.toThrow();
      await expect(
        pg.db.insert(aiPeriods).values({ ...period, ordinal: 2, organizationId: another }),
      ).rejects.toThrow();
      await expect(pg.db.insert(aiCommands).values(request)).rejects.toThrow();
      const rule = {
        organizationId,
        userId: actorId,
        actorId,
        layer: "organization" as const,
        version: 1,
      };
      await expect(pg.db.insert(aiQuotaRules).values({ ...rule, limit: -1n })).rejects.toThrow();
      await pg.db.insert(aiQuotaRules).values({ ...rule, limit: 0n });
      await expect(pg.db.insert(aiQuotaRules).values(rule)).rejects.toThrow();
      await pg.db.insert(aiPaymentEvents).values({
        organizationId,
        subscriptionId,
        version: 1,
        actorId,
        kind: "receipt",
        amountFen: 100n,
        businessDate: "2027-01-31",
        reason: "",
      });
      await pg.db.update(users).set({ status: "disabled" }).where(eq(users.id, actorId));
      expect(await pg.db.select().from(aiPaymentEvents)).toHaveLength(1);
    });
  },
  30000,
);
