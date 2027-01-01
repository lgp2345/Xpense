import { randomUUID } from "node:crypto";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { ChatMessageStatus, ChatSend, PermissionKey } from "@xpense/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { requestContext } from "../../common/request-context/request-context.js";
import type { AppDb, AppDbTransaction } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";
import { chatMessages as messages, chatConversations as threads } from "../../db/schema/ai-chat.js";
import { owned, turnPermissions } from "./ai-chat.repository.js";
import { interruptExpired } from "./chat-expiry.js";
import { selectedRow } from "./chat-references.js";
import { type ReadQuery, replaySource } from "./chat-replay.js";
import { type ChatReplyAccess, canReadReply } from "./chat-reply-access.js";
import { readSnapshot } from "./chat-snapshot.repository.js";
import type { ChatOwner } from "./chat-space.js";

const storedReference = z.strictObject({ snapshotId: z.uuid(), ordinal: z.int().positive() });
type ChatMessageRow = typeof messages.$inferSelect;

export type NewChatRun = {
  kind: "new";
  message: Pick<ChatMessageRow, "id">;
  question: string;
  history: ChatMessageRow[];
  reference?: ReturnType<typeof selectedRow>;
  permissions?: PermissionKey[];
  replay?: ReadQuery[];
};

type ChatGenerationReservation =
  | NewChatRun
  | {
      kind: "replay";
      message: ChatMessageRow;
      status: Exclude<ChatMessageStatus, "generating">;
    };

@Injectable()
export class ChatGenerationRepository {
  constructor(@Inject(DB) private readonly db: AppDb) {}
  async reserve(
    tx: AppDbTransaction,
    owner: ChatOwner,
    input: ChatSend,
  ): Promise<ChatGenerationReservation> {
    const { conversationId, clientRequestId } = input;
    const [thread] = await tx
      .select()
      .from(threads)
      .where(owned(owner, conversationId))
      .for("update");
    if (!thread) throw new NotFoundException("会话不存在");
    await interruptExpired(tx, conversationId);
    const [previous] = await tx
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.clientRequestId, clientRequestId),
          eq(messages.role, "assistant"),
        ),
      );
    if (previous) {
      if (previous.status === "generating") throw new ConflictException("这条回复正在生成");
      return { kind: "replay" as const, message: previous, status: previous.status };
    }
    const rows = (
      await tx
        .select()
        .from(messages)
        .where(eq(messages.conversationId, conversationId))
        .orderBy(desc(messages.sequence))
        .limit(100)
    ).reverse();
    const last = rows.at(-1);
    if (last?.status === "generating") throw new ConflictException("请等待当前回复完成");
    let history = rows;
    let sequence = last?.sequence ?? 0;
    let question: string;
    let reference: NewChatRun["reference"];
    let permissions: PermissionKey[] = [];
    let originQuestionId: string | undefined,
      sourceMessageId: string | undefined,
      replay: ReadQuery[] | undefined;
    const resolveSelection = async (selection: z.infer<typeof storedReference>) => {
      const { snapshot, permissions: required } = await readSnapshot(tx, owner, {
        conversationId,
        snapshotId: selection.snapshotId,
      });
      reference = selectedRow(snapshot, selection.ordinal);
      permissions = [...new Set([...permissions, ...required])];
    };
    if ("regenerateMessageId" in input) {
      const original = await replaySource(tx, owner, conversationId, input.regenerateMessageId);
      originQuestionId = original.question.id;
      sourceMessageId = original.source.id;
      question = original.question.content;
      permissions = original.source.requiredPermissions;
      replay = original.queries;
      if (original.question.selection)
        await resolveSelection(storedReference.parse(original.question.selection));
      history = rows.filter((row) => row.sequence < original.question.sequence);
    } else if ("text" in input) {
      originQuestionId = randomUUID();
      if (input.reference) await resolveSelection(input.reference);
      question = input.text;
      await tx.insert(messages).values({
        conversationId,
        clientRequestId,
        sequence: ++sequence,
        role: "user",
        id: originQuestionId,
        content: question,
        selection: input.reference,
        requiredPermissions: permissions,
        status: "completed",
      });
    } else {
      if (
        !last ||
        last.id !== input.retryMessageId ||
        last.sourceMessageId ||
        last.terminationReason === "disconnect" ||
        !(last.status === "failed" || last.status === "interrupted")
      )
        throw new ConflictException("仅可重试最近一条中断或失败的回复");
      const [user] = await tx
        .select({
          id: messages.id,
          selection: messages.selection,
          sequence: messages.sequence,
          content: messages.content,
          requiredPermissions: turnPermissions,
        })
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), eq(messages.role, "user")))
        .orderBy(desc(messages.sequence))
        .limit(1);
      if (!user) throw new ConflictException("原问题不存在");
      if (owner.viewer && !canReadReply(owner.viewer, user.requiredPermissions))
        throw new NotFoundException("原问题不存在");
      if (user.selection) await resolveSelection(storedReference.parse(user.selection));
      originQuestionId = user.id;
      question = user.content;
      history = rows.filter((row) => row.sequence < user.sequence);
    }
    const [reply] = await tx
      .insert(messages)
      .values({
        conversationId,
        clientRequestId,
        sequence: ++sequence,
        role: "assistant",
        traceId: requestContext.currentSpan()?.traceId ?? null,
        originQuestionId,
        sourceMessageId,
        requiredPermissions: permissions,
        status: "generating",
      })
      .returning({ id: messages.id });
    if (!reply) throw new Error("创建回复失败");
    await tx
      .update(threads)
      .set({
        updatedAt: new Date(),
        ...(!last ? { title: Array.from(question).slice(0, 24).join("") } : {}),
      })
      .where(eq(threads.id, conversationId));
    return {
      kind: "new",
      message: reply,
      question,
      history,
      ...(reference ? { reference, permissions } : {}),
      ...(replay ? { replay, permissions } : {}),
    };
  }
  /** 在访问租赁服务前通过同一条条件更新固定组织，禁止并发换绑。 */
  async bindOrganization(owner: ChatOwner, conversationId: string, replyId: string) {
    if (owner.space !== "personal" || !owner.activeOrganizationId)
      throw new NotFoundException("会话不存在");
    const [bound] = await this.db
      .update(threads)
      .set({ boundOrganizationId: owner.activeOrganizationId })
      .where(
        and(
          owned(owner, conversationId),
          sql`EXISTS (SELECT 1 FROM chat_messages r WHERE r.conversation_id=${threads.id} AND r.id=${replyId} AND r.status='generating')`,
        ),
      )
      .returning({ id: threads.id });
    if (!bound) throw new NotFoundException("会话不存在");
  }
  async recordReads(id: string, readQueries: ReadQuery[]) {
    await this.db
      .update(messages)
      .set({ readQueries })
      .where(
        and(
          eq(messages.id, id),
          eq(messages.status, "generating"),
          eq(messages.containsContact, false),
        ),
      );
  }
  async requestStop(owner: ChatOwner, conversationId: string, requestId: string) {
    const [reply] = await this.db
      .update(messages)
      .set({
        terminationReason: sql`CASE WHEN ${messages.status}='generating' THEN 'user_stop' ELSE ${messages.terminationReason} END`,
      })
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.clientRequestId, requestId),
          eq(messages.role, "assistant"),
          sql`EXISTS (SELECT 1 FROM ${threads} WHERE ${owned(owner, conversationId)})`,
        ),
      )
      .returning({ id: messages.id });
    if (!reply) throw new NotFoundException("回复不存在");
    return reply.id;
  }
  async isStopped(id: string) {
    const [row] = await this.db
      .select({ reason: messages.terminationReason, status: messages.status })
      .from(messages)
      .where(eq(messages.id, id));
    return row?.status !== "generating" || row.reason === "user_stop";
  }
  async save(
    id: string,
    content: string,
    status: ChatMessageStatus,
    reason?: "disconnect" | "timeout",
  ) {
    const stopped = sql`${messages.terminationReason}='user_stop'`;
    await this.db
      .update(messages)
      .set({
        content:
          reason === "disconnect" ? sql`CASE WHEN ${stopped} THEN ${content} ELSE '' END` : content,
        status:
          status === "generating"
            ? status
            : sql`CASE WHEN ${stopped} THEN 'interrupted' ELSE ${status} END`,
        terminationReason: reason
          ? sql`COALESCE(${messages.terminationReason},${reason})`
          : undefined,
        updatedAt: new Date(),
      })
      .where(and(eq(messages.id, id), eq(messages.status, "generating")));
  }

  async recordReplyAccess(
    id: string,
    access: ChatReplyAccess,
    selection?: object | null,
  ): Promise<void> {
    const updated = await this.db
      .update(messages)
      .set({
        requiredPermissions: sql<PermissionKey[]>`ARRAY(
          SELECT DISTINCT item.permission
          FROM unnest(${messages.requiredPermissions} || ${sql.param(access.requiredPermissions, messages.requiredPermissions)}::text[]) AS item(permission)
          ORDER BY item.permission
        )::text[]`,
        containsContact: sql<boolean>`${messages.containsContact} OR ${access.containsContact}`,
        ...(selection === undefined ? {} : { selection }),
        updatedAt: new Date(),
      })
      .where(
        and(eq(messages.id, id), eq(messages.role, "assistant"), eq(messages.status, "generating")),
      )
      .returning({ id: messages.id });
    if (updated.length === 0) throw new ConflictException("只能为生成中的助手回复记录权限依赖");
  }
}
