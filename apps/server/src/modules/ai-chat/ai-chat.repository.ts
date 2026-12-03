import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { ChatConversation, ChatHistory, PageResult } from "@xpense/shared";
import { and, count, desc, eq, isNull, lt } from "drizzle-orm";
import type { AppDb, AppDbExecutor } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";
import { chatMessages as messages, chatConversations as threads } from "../../db/schema/ai-chat.js";
import { interruptExpired } from "./chat-expiry.js";
import { type ChatReplyAuthContext, visibleReplyContent } from "./chat-reply-access.js";
import type { ChatOwner } from "./chat-space.js";
import type { HistoryDto, ListDto } from "./dto/ai-chat.dto.js";
export function owned(owner: ChatOwner, id?: string) {
  return and(
    eq(threads.userId, owner.userId),
    eq(threads.space, owner.space),
    owner.organizationId
      ? eq(threads.organizationId, owner.organizationId)
      : isNull(threads.organizationId),
    id ? eq(threads.id, id) : undefined,
  );
}
function summary(row: typeof threads.$inferSelect): ChatConversation {
  return { id: row.id, title: row.title, updatedAt: row.updatedAt.toISOString() };
}
@Injectable()
export class AiChatRepository {
  constructor(@Inject(DB) private readonly db: AppDb) {}
  async list(owner: ChatOwner, { page, pageSize }: ListDto): Promise<PageResult<ChatConversation>> {
    const where = owned(owner);
    const [rows, [total]] = await Promise.all([
      this.db
        .select()
        .from(threads)
        .where(where)
        .orderBy(desc(threads.updatedAt), desc(threads.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db.select({ n: count() }).from(threads).where(where),
    ]);
    return { items: rows.map(summary), total: total?.n ?? 0, page, pageSize };
  }
  async find(executor: AppDbExecutor, owner: ChatOwner, id: string) {
    const [row] = await executor.select().from(threads).where(owned(owner, id)).limit(1);
    if (!row) throw new NotFoundException("会话不存在");
    return row;
  }
  async create(owner: ChatOwner, id: string) {
    await this.db
      .insert(threads)
      .values({ ...owner, id })
      .onConflictDoNothing();
    return summary(await this.find(this.db, owner, id));
  }
  async history(
    owner: ChatOwner,
    input: HistoryDto,
    authContext: ChatReplyAuthContext,
  ): Promise<ChatHistory> {
    await this.find(this.db, owner, input.conversationId);
    await interruptExpired(this.db, input.conversationId);
    const rows = await this.db
      .select({
        id: messages.id,
        sequence: messages.sequence,
        clientRequestId: messages.clientRequestId,
        role: messages.role,
        status: messages.status,
        content: messages.content,
        requiredPermissions: messages.requiredPermissions,
      })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, input.conversationId),
          input.beforeSequence ? lt(messages.sequence, input.beforeSequence) : undefined,
        ),
      )
      .orderBy(desc(messages.sequence))
      .limit(input.pageSize + 1);
    const more = rows.length > input.pageSize;
    if (more) rows.pop();
    rows.reverse();
    const items = rows.map(({ requiredPermissions, ...message }) => ({
      ...message,
      content: visibleReplyContent(authContext, requiredPermissions, message.content),
    }));
    return { items, beforeSequence: more ? (items[0]?.sequence ?? null) : null };
  }
}
