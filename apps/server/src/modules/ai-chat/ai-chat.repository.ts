import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type {
  ChatBlock,
  ChatConversation,
  ChatHistory,
  PageResult,
  PermissionKey,
} from "@xpense/shared";
import { and, count, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { AppDb, AppDbExecutor } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";
import { chatMessages as messages, chatConversations as threads } from "../../db/schema/ai-chat.js";
import { interruptExpired } from "./chat-expiry.js";
import {
  type ChatReplyAuthContext,
  canReadReply,
  visibleReplyContent,
} from "./chat-reply-access.js";
import type { ChatOwner } from "./chat-space.js";
import type { HistoryDto, ListDto } from "./dto/ai-chat.dto.js";
export function owned(owner: ChatOwner, id?: string) {
  return and(
    eq(threads.userId, owner.userId),
    eq(threads.space, owner.space),
    owner.organizationId
      ? eq(threads.organizationId, owner.organizationId)
      : isNull(threads.organizationId),
    or(
      isNull(threads.boundOrganizationId),
      owner.activeOrganizationId
        ? eq(threads.boundOrganizationId, owner.activeOrganizationId)
        : undefined,
    ),
    id ? eq(threads.id, id) : undefined,
  );
}
// 跨页读取提问时，一并校验该问题所有回复（含重试）的权限。
export const turnPermissions = sql<PermissionKey[]>`CASE WHEN ${messages.role}='user' THEN ARRAY(
SELECT DISTINCT unnest(r.required_permissions) FROM chat_messages r
WHERE r.conversation_id=chat_messages.conversation_id AND (r.origin_question_id=chat_messages.id OR (r.origin_question_id IS NULL AND r.sequence>=chat_messages.sequence
AND r.sequence<COALESCE((SELECT min(q.sequence) FROM chat_messages q WHERE q.conversation_id=chat_messages.conversation_id AND q.role='user' AND q.sequence>chat_messages.sequence),2147483647)))
) ELSE ${messages.requiredPermissions} END`;
function visibleTitle(owner: ChatOwner) {
  return owner.viewer?.isSuperAdmin
    ? threads.title
    : sql<string>`CASE WHEN EXISTS (
SELECT 1 FROM chat_messages r WHERE r.conversation_id=chat_conversations.id
AND NOT (r.required_permissions <@ ${sql.param(owner.viewer?.permissions ?? [], messages.requiredPermissions)}::text[])
) THEN '当前无权查看' ELSE ${threads.title} END`;
}
function summary(
  row: Pick<typeof threads.$inferSelect, "id" | "title" | "updatedAt">,
): ChatConversation {
  return { id: row.id, title: row.title, updatedAt: row.updatedAt.toISOString() };
}
@Injectable()
export class AiChatRepository {
  constructor(@Inject(DB) private readonly db: AppDb) {}
  async visibleTitles(owner: ChatOwner, ids: string[]): Promise<Map<string, string>> {
    const rows = await this.db
      .select({ id: threads.id, title: visibleTitle(owner) })
      .from(threads)
      .where(and(owned(owner), inArray(threads.id, ids)));
    return new Map(rows.map((row) => [row.id, row.title]));
  }
  async list(owner: ChatOwner, { page, pageSize }: ListDto): Promise<PageResult<ChatConversation>> {
    const where = owned(owner);
    const title = visibleTitle(owner);
    const [rows, [total]] = await Promise.all([
      this.db
        .select({ id: threads.id, updatedAt: threads.updatedAt, title })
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
      .values({
        userId: owner.userId,
        space: owner.space,
        organizationId: owner.organizationId,
        id,
      })
      .onConflictDoNothing();
    const [row] = await this.db
      .select({ id: threads.id, updatedAt: threads.updatedAt, title: visibleTitle(owner) })
      .from(threads)
      .where(owned(owner, id));
    if (!row) throw new NotFoundException("会话不存在");
    return summary(row);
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
        originQuestionId: messages.originQuestionId,
        sourceMessageId: messages.sourceMessageId,
        canRegenerate: sql<boolean>`(${messages.readQueries} IS NOT NULL AND ${messages.status}='completed' AND NOT ${messages.containsContact})`,
        sequence: messages.sequence,
        clientRequestId: messages.clientRequestId,
        role: messages.role,
        status: messages.status,
        content: messages.content,
        requiredPermissions: turnPermissions,
        blocks: sql<ChatBlock[] | null>`(SELECT jsonb_agg(jsonb_build_object(
         'type','table','snapshotId',s.id,'columns',s.columns,'total',s.total,'truncated',s.truncated,
         'queriedAt',to_char(s.queried_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'rows',coalesce((select jsonb_agg(e.value->'cells' order by e.ordinality) from jsonb_array_elements(s.rows) with ordinality e where e.ordinality<=500),'[]'::jsonb)
        ) ORDER BY s.queried_at,s.id) FROM chat_snapshots s WHERE s.message_id=chat_messages.id AND NOT chat_messages.contains_contact)`,
      })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, input.conversationId),
          sql`${messages.terminationReason} IS DISTINCT FROM 'disconnect'`,
          // 读取期间可能首次绑定组织，在返回正文的同一条语句中重新检查。
          sql`EXISTS (SELECT 1 FROM ${threads} WHERE ${owned(owner, input.conversationId)})`,
          input.beforeSequence ? lt(messages.sequence, input.beforeSequence) : undefined,
        ),
      )
      .orderBy(desc(messages.sequence))
      .limit(input.pageSize + 1);
    const more = rows.length > input.pageSize;
    if (more) rows.pop();
    rows.reverse();
    const items = rows.map(
      ({
        requiredPermissions,
        blocks,
        originQuestionId,
        sourceMessageId,
        canRegenerate,
        ...message
      }) => ({
        ...(canReadReply(authContext, requiredPermissions)
          ? {
              ...(originQuestionId ? { originQuestionId } : {}),
              ...(sourceMessageId ? { sourceMessageId } : {}),
              ...(canRegenerate ? { canRegenerate } : {}),
            }
          : {}),
        ...(blocks && canReadReply(authContext, requiredPermissions) ? { blocks } : {}),
        ...message,
        content: visibleReplyContent(authContext, requiredPermissions, message.content),
      }),
    );
    return { items, beforeSequence: more ? (items[0]?.sequence ?? null) : null };
  }
}
