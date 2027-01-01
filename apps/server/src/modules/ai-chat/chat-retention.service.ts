import { ConflictException, Injectable } from "@nestjs/common";
import { type ChatTaskStatus, chatSpaces } from "@xpense/shared";
import { and, eq, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { chatConversations, chatMessages } from "../../db/schema/ai-chat.js";
import { chatBatches, chatTasks } from "../../db/schema/ai-chat-tasks.js";
import { ConversationUsageService } from "../ai-billing/conversation-usage.service.js";
import { ChatTaskRepository } from "./chat-task.repository.js";
import { scopedOwner } from "./chat-tool-scope.js";
export const deleteConversationSchema = z.strictObject({
  space: z.enum(chatSpaces),
  id: z.uuid(),
  cancelRemaining: z.boolean(),
});
export function cleanupDates(now: Date) {
  return {
    draft: new Date(now.getTime() - 7 * 86400000),
    terminal: new Date(now.getTime() - 90 * 86400000),
  };
}
export function deleteDecision(status: ChatTaskStatus, cancelRemaining: boolean) {
  return status === "draft" || status === "pending" || (status === "queued" && cancelRemaining)
    ? "cancel"
    : "keep";
}
@Injectable()
export class ChatRetentionService {
  constructor(
    private readonly transactions: DatabaseTransactionService,
    private readonly repo: ChatTaskRepository,
    private readonly usage: ConversationUsageService,
  ) {}
  deleteConversation(auth: SessionAuthContext, input: z.output<typeof deleteConversationSchema>) {
    return this.transactions.run(async (tx) => {
      await this.repo.source(tx, scopedOwner(auth, input.space), input.id);
      const [active] = await tx
        .select({ id: chatMessages.id })
        .from(chatMessages)
        .where(
          and(eq(chatMessages.conversationId, input.id), eq(chatMessages.status, "generating")),
        )
        .limit(1);
      if (active) throw new ConflictException("请先停止生成");
      const now = new Date();
      if (input.cancelRemaining)
        await tx
          .update(chatBatches)
          .set({ status: "cancelled", leaseId: null, leaseUntil: null, finishedAt: now })
          .where(
            and(
              eq(chatBatches.conversationId, input.id),
              inArray(chatBatches.status, ["queued", "paused"]),
            ),
          );
      const rows = await tx
        .select({ id: chatTasks.id, status: chatTasks.status })
        .from(chatTasks)
        .where(eq(chatTasks.conversationId, input.id))
        .for("update");
      const cancel = rows.filter(
        (r) => deleteDecision(r.status, input.cancelRemaining) === "cancel",
      );
      if (cancel.length)
        await tx
          .update(chatTasks)
          .set({ status: "cancelled", values: {}, origins: {}, finishedAt: now })
          .where(
            inArray(
              chatTasks.id,
              cancel.map((r) => r.id),
            ),
          );
      await this.usage.markDeleted(tx, auth.userId, input.id);
      await tx.delete(chatMessages).where(eq(chatMessages.conversationId, input.id));
      await tx.delete(chatConversations).where(eq(chatConversations.id, input.id));
      return { cancelled: cancel.length, retained: rows.length - cancel.length };
    });
  }
  expireTasks(now = new Date()) {
    const { draft, terminal } = cleanupDates(now);
    return this.transactions.run(async (tx) => {
      const expired = await tx
        .update(chatTasks)
        .set({ status: "expired", finishedAt: now, values: {}, origins: {} })
        .where(and(eq(chatTasks.status, "draft"), lte(chatTasks.lastEditedAt, draft)))
        .returning({ id: chatTasks.id });
      const removed = await tx
        .delete(chatTasks)
        .where(
          and(
            inArray(chatTasks.status, ["expired", "completed", "cancelled"]),
            lte(chatTasks.finishedAt, terminal),
          ),
        )
        .returning({ id: chatTasks.id });
      await tx.delete(chatBatches).where(lte(chatBatches.finishedAt, terminal));
      return { expired: expired.length, removed: removed.length };
    });
  }
}
