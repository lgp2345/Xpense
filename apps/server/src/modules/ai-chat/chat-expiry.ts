import { and, eq, lt, sql } from "drizzle-orm";
import type { AppDbExecutor } from "../../db/db.module.js";
import { chatMessages as messages } from "../../db/schema/ai-chat.js";
/** 两分钟的生成期限过后，额外留一分钟收尾，再回收失联的生成记录。 */
export async function interruptExpired(db: AppDbExecutor, conversationId: string) {
  await db
    .update(messages)
    .set({
      status: "interrupted",
      terminationReason: sql`coalesce(${messages.terminationReason},'disconnect')`,
      content: sql`case when ${messages.terminationReason}='user_stop' then ${messages.content} else '' end`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.status, "generating"),
        lt(messages.updatedAt, new Date(Date.now() - 180000)),
      ),
    );
}
