import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { chatConversations } from "../../db/schema/ai-chat.js";
import { aiModelCalls, aiUsageRuns } from "../../db/schema/ai-usage.js";
import { aiConversationUsage, aiUsageDays } from "../../db/schema/ai-usage-summary.js";
import { organizations, users } from "../../db/schema/identity.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { AiChatRepository } from "../ai-chat/ai-chat.repository.js";
import { MyUsageController } from "../ai-chat/my-usage.controller.js";
import { AccessRepository } from "../iam/access.repository.js";
import { AccessService } from "../iam/access.service.js";
import { ConversationUsageRepository } from "./conversation-usage.repository.js";
import { EntitlementRepository } from "./entitlement.repository.js";
import { EntitlementService } from "./entitlement.service.js";
import { QuotaRepository } from "./quota.repository.js";
import { QuotaService } from "./quota.service.js";
import {
  billingServices,
  billingTestUrl,
  open,
  platform,
  setupBilling,
} from "./subscription.test-fixture.js";
import { UsageQueryRepository } from "./usage-query.repository.js";
import { UsageQueryService } from "./usage-query.service.js";

afterEach(() => {
  vi.useRealTimers();
});
it.skipIf(!billingTestUrl)(
  "本人和组织使用不同字段白名单，切换组织、删除明细均保留统计隔离",
  async () => {
    if (!billingTestUrl) throw Error("缺少隔离库");
    await withRentalPostgres(billingTestUrl, async (pg) => {
      await pg.applyMigrations();
      const { db } = pg;
      await setupBilling(db);
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2027-04-02T05:00:00Z"));
      const { orders, txs, subscriptions, audit, commands } = billingServices(db);
      const auth = {
        ...platform,
        accessScope: "organization" as const,
        organizationId: open.organizationId,
      };
      const { organizationId, userId } = auth;
      const otherOrg = randomUUID(),
        otherUser = randomUUID(),
        replyId = randomUUID(),
        conversationId = randomUUID();
      await db.insert(users).values({ id: otherUser, username: "other", passwordHash: "unused" });
      await db
        .insert(organizations)
        .values({ id: otherOrg, name: "其他组织", createdByUserId: userId });
      const { periodId } = await subscriptions.purchase(platform, open);
      const second = await subscriptions.purchase(platform, {
        ...open,
        requestId: randomUUID(),
        organizationId: otherOrg,
      });
      if (!periodId || !second.periodId) throw Error("未创建账期");
      const access = new AccessService(new AccessRepository(db));
      const quotas = new QuotaService(txs, orders, new QuotaRepository(), commands, access, audit);
      const usage = new UsageQueryService(
        txs,
        new UsageQueryRepository(),
        new ConversationUsageRepository(),
        new EntitlementService(new EntitlementRepository(), orders),
        quotas,
        access,
      );
      const controller = new MyUsageController(usage, new AiChatRepository(db));
      const row = {
        organizationId,
        userId,
        periodId,
        scope: "personal" as const,
        localDate: "2027-04-02",
        tokens: 80n,
        messages: 1,
        calls: 1,
      };
      await db
        .insert(aiUsageDays)
        .values([
          row,
          { ...row, userId: otherUser, tokens: 20n },
          { ...row, organizationId: otherOrg, periodId: second.periodId, tokens: 210n },
        ]);
      await db
        .insert(chatConversations)
        .values({ id: conversationId, userId, space: "personal", title: "本人会话" });
      await db
        .insert(aiConversationUsage)
        .values({ ...row, conversationId, lastUsedAt: new Date() });
      await db.insert(aiUsageRuns).values({
        id: replyId,
        userId,
        organizationId,
        periodId,
        conversationId,
        scope: row.scope,
        localDate: row.localDate,
        acceptedAt: new Date(),
      });
      await db.insert(aiModelCalls).values({
        replyId,
        round: 1,
        provider: "test",
        model: "example",
        tokens: 80n,
        calledAt: new Date(),
        cost: "0.34000000",
        status: "calculated",
      });
      const scope = "organization",
        page = { page: 1, pageSize: 20 };
      const mine = await usage.mine(auth, { scope });
      expect(mine).toMatchObject({
        userId,
        used: "80",
        orgUsed: "100",
        daily: [{ date: row.localDate, tokens: "80" }],
      });
      expect((await usage.mine({ ...auth, organizationId: otherOrg }, { scope })).used).toBe("210");
      expect((await usage.periods(auth, { ...page, scope })).items).toMatchObject([{ periodId }]);
      await expect(usage.mine(auth, { scope, periodId: second.periodId })).rejects.toMatchObject({
        status: 404,
      });
      const conversations = await controller.conversations(auth, { scope, ...page, periodId });
      expect(conversations.items[0]).toMatchObject({ title: "本人会话", tokens: "80" });
      expect(conversations.items[0]).not.toHaveProperty("conversationId");
      const q = { ...page, from: row.localDate, to: row.localDate, memberId: userId };
      const details = await usage.details(auth, q);
      expect(details.items[0]).toMatchObject({ tokens: "80", scope: "personal", model: "example" });
      expect(Object.keys(details.items[0] ?? {}).sort()).toEqual([
        "calledAt",
        "memberId",
        "model",
        "name",
        "scope",
        "tokens",
      ]);
      expect((await usage.details(auth, { ...q, scope: "organization" })).items).toHaveLength(0);
      expect(() =>
        usage.org({ ...auth, isSuperAdmin: false, permissions: ["ai_usage:details"] }, q),
      ).toThrow();
      await db.delete(aiModelCalls);
      expect((await usage.details(auth, q)).items).toHaveLength(0);
      const result = await usage.org(auth, { ...q, keyword: "operator" });
      expect(result.items).toEqual([
        { memberId: userId, name: "operator", messages: 1, tokens: "80" },
      ]);
      expect(result.summary.orgUsed).toBe("100");
    });
  },
  30000,
);
