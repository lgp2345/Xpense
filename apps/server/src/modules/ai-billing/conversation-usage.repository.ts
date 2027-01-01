import { Injectable } from "@nestjs/common";
import { and, count, countDistinct, desc, eq, isNull, sql } from "drizzle-orm";
import type { AppDbTransaction } from "../../db/db.module.js";
import { aiConversationUsage as usages } from "../../db/schema/ai-usage-summary.js";
export type UsageOwner = { userId: string; organizationId: string | null; periodId: string | null };
@Injectable()
export class ConversationUsageRepository {
  async markDeleted(tx: AppDbTransaction, userId: string, conversationId: string) {
    await tx
      .update(usages)
      .set({ deleted: true })
      .where(and(eq(usages.userId, userId), eq(usages.conversationId, conversationId)));
  }
  async list(
    tx: AppDbTransaction,
    owner: UsageOwner,
    { page, pageSize }: { page: number; pageSize: number },
  ) {
    const where = and(
      eq(usages.userId, owner.userId),
      owner.organizationId
        ? eq(usages.organizationId, owner.organizationId)
        : isNull(usages.organizationId),
      owner.periodId ? eq(usages.periodId, owner.periodId) : isNull(usages.periodId),
    );
    // 将已删除会话投影到唯一的空键，既不返回原引用也不依赖会话表的生命周期。
    const key = sql<
      string | null
    >`case when ${usages.deleted} then null else ${usages.conversationId} end`;
    const latest = sql`max(${usages.lastUsedAt})`;
    const groups = tx
      .select({ key: key.as("key") })
      .from(usages)
      .where(where)
      .groupBy(key)
      .as("groups");
    const [n] = await tx.select({ total: count() }).from(groups);
    const items = await tx
      .select({
        conversationId: key,
        scope: sql<typeof usages.$inferSelect.scope>`min(${usages.scope})`,
        deletedCount: countDistinct(
          sql`case when ${usages.deleted} then ${usages.conversationId} end`,
        ),
        tokens: sql<string>`sum(${usages.tokens})::text`,
        messages: sql<number>`sum(${usages.messages})`.mapWith(Number),
        lastUsedAt: latest.mapWith(usages.lastUsedAt),
      })
      .from(usages)
      .where(where)
      .groupBy(key)
      .orderBy(desc(latest), key)
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    return { items, page, pageSize, total: n?.total ?? 0 };
  }
}
