import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { chatConversations } from "../../db/schema/ai-chat.js";
import { aiConversationUsage as usages } from "../../db/schema/ai-usage-summary.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { ChatRetentionService } from "../ai-chat/chat-retention.service.js";
import { ChatTaskRepository } from "../ai-chat/chat-task.repository.js";
import { ConversationUsageRepository } from "./conversation-usage.repository.js";
import { ConversationUsageService } from "./conversation-usage.service.js";
import { billingTestUrl, platform, setupBilling } from "./subscription.test-fixture.js";

it.skipIf(!billingTestUrl)(
  "跨组织个人会话删除只合并本人同一账期的统计，并与会话删除一起回滚",
  async () => {
    if (!billingTestUrl) throw Error("缺少隔离库");
    await withRentalPostgres(billingTestUrl, async (pg) => {
      await pg.applyMigrations();
      const { db } = pg,
        { userId } = platform;
      await setupBilling(db);
      const a = randomUUID(),
        b = randomUUID(),
        period = randomUUID(),
        conversationId = randomUUID();
      await db
        .insert(chatConversations)
        .values({ userId, id: conversationId, space: "personal", title: "原有标题" });
      const base = {
        userId,
        scope: "personal" as const,
        periodId: period,
        tokens: 3000n,
        messages: 1,
        calls: 1,
        lastUsedAt: new Date(),
        conversationId,
      };
      await db.insert(usages).values([
        { ...base, organizationId: a },
        { ...base, organizationId: b },
        { ...base, organizationId: a, deleted: true, conversationId: randomUUID() },
        { ...base, organizationId: a, userId: randomUUID() },
      ]);
      const transactions = new DatabaseTransactionService(db);
      const repo = new ConversationUsageRepository();
      const usage = new ConversationUsageService(repo);
      const retention = new ChatRetentionService(transactions, new ChatTaskRepository(db), usage);
      const remove = () =>
        retention.deleteConversation(platform, {
          id: conversationId,
          space: "personal",
          cancelRemaining: false,
        });
      const original = usage.markDeleted.bind(usage);
      vi.spyOn(usage, "markDeleted").mockImplementationOnce(async (...args) => {
        await original(...args);
        throw new Error("模拟回滚");
      });
      await expect(remove()).rejects.toThrow("模拟回滚");
      expect(await db.select().from(chatConversations)).toHaveLength(1);
      expect(await db.select().from(usages).where(eq(usages.deleted, true))).toHaveLength(1);
      await remove();
      await db
        .update(usages)
        .set({ tokens: sql`${usages.tokens} + 4000` })
        .where(
          and(
            eq(usages.organizationId, a),
            eq(usages.userId, userId),
            eq(usages.conversationId, conversationId),
          ),
        );
      const list = (organizationId: string) =>
        transactions.run((tx) =>
          repo.list(tx, { organizationId, userId, periodId: period }, { page: 1, pageSize: 10 }),
        );
      expect((await list(a)).items).toMatchObject([
        { deletedCount: 2, tokens: "10000", messages: 2, conversationId: null },
      ]);
      expect((await list(b)).items).toMatchObject([
        { deletedCount: 1, tokens: "3000", messages: 1, conversationId: null },
      ]);
      expect(await db.select().from(usages).where(eq(usages.deleted, false))).toHaveLength(1);
    });
  },
);
