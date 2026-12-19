import { ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { chatSpaces } from "@xpense/shared";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import type { AppDb } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";
import {
  systemLogs as logs,
  chatMessages as messages,
  chatConversations as threads,
} from "../../db/schema.js";
import { owned } from "./ai-chat.repository.js";
import { scopedOwner } from "./chat-tool-scope.js";
export const traceSchema = z.strictObject({ space: z.enum(chatSpaces), messageId: z.uuid() });
type Metric = Pick<
  typeof logs.$inferSelect,
  "category" | "durationMs" | "inputTokens" | "outputTokens" | "isError"
>;
export function summarizeTrace(traceId: string | null, rows: Metric[]) {
  const ai = rows.filter((r) => r.category === "ai");
  function tokens(field: "inputTokens" | "outputTokens") {
    return ai.length && ai.every((r) => r[field] !== null)
      ? ai.reduce((sum, r) => sum + (r[field] ?? 0), 0)
      : null;
  }
  return {
    traceId,
    inputTokens: tokens("inputTokens"),
    outputTokens: tokens("outputTokens"),
    calls: rows.map((r) => ({
      kind: r.category === "ai" ? "模型" : "工具",
      durationMs: Math.round(r.durationMs),
      failed: r.isError,
    })),
  };
}
@Injectable()
export class ChatTraceService {
  constructor(@Inject(DB) private readonly db: AppDb) {}
  async getTraceSummary(auth: SessionAuthContext, input: z.output<typeof traceSchema>) {
    if (!auth.isSuperAdmin) throw new ForbiddenException("无权查看调试摘要");
    const [message] = await this.db
      .select({ traceId: messages.traceId })
      .from(messages)
      .innerJoin(threads, eq(threads.id, messages.conversationId))
      .where(
        and(
          owned(scopedOwner(auth, input.space)),
          eq(messages.id, input.messageId),
          eq(messages.role, "assistant"),
        ),
      );
    if (!message) throw new NotFoundException("消息不存在");
    if (!message.traceId) return summarizeTrace(null, []);
    const rows = await this.db
      .select({
        category: logs.category,
        durationMs: logs.durationMs,
        isError: logs.isError,
        inputTokens: logs.inputTokens,
        outputTokens: logs.outputTokens,
      })
      .from(logs)
      .where(
        and(
          eq(logs.traceId, message.traceId),
          eq(logs.userId, auth.userId),
          gt(logs.expiresAt, sql`now()`),
          inArray(logs.category, ["ai", "tool"]),
        ),
      )
      .orderBy(logs.startedAt);
    return summarizeTrace(message.traceId, rows);
  }
}
