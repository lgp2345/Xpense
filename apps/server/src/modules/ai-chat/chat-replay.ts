import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDbTransaction } from "../../db/db.module.js";
import { chatMessages as messages } from "../../db/schema/ai-chat.js";
import type { ChatModelToolOptions } from "./chat-model.js";
import { canReadReply } from "./chat-reply-access.js";
import type { ChatOwner } from "./chat-space.js";

const safeNames = new Set([
  "list_personal_entries",
  "personal_monthly",
  "list_properties",
  "get_property",
  "search_spaces",
  "list_available_spaces",
  "list_contracts",
  "get_contract",
  "check_availability",
  "list_bills",
  "get_bill",
  "list_tenants",
  "get_tenant",
  "list_bill_cash",
  "list_settlement_cash",
]);
const args = z.record(z.string(), z.unknown());
export type ReadQuery = { name: string; input: Record<string, unknown> };

/** 仅记录已通过工具校验的只读调用。相对时间用领域返回的绝对日期替换。 */
export function describeRead(name: string, input: unknown, result: unknown): ReadQuery | null {
  if (!safeNames.has(name)) return null;
  const parsed = args.safeParse(input),
    response = args.safeParse(result);
  if (!parsed.success || !response.success) return null;
  const data = response.data;
  if (
    ["invalid_input", "needs_clarification", "conflict", "not_found"].includes(String(data.status))
  )
    return null;
  const frozen = { ...parsed.data };
  if (name === "list_personal_entries" && frozen.recentDays) {
    if (!data.dateFrom || !data.dateTo) return null;
    delete frozen.recentDays;
    Object.assign(frozen, { dateFrom: data.dateFrom, dateTo: data.dateTo });
  }
  if (name === "check_availability") {
    if (!data.startDate || !data.endDate) return null;
    Object.assign(frozen, { startDate: data.startDate, endDate: data.endDate });
  }
  return { name, input: frozen };
}
export async function replayQueries(
  queries: ReadQuery[],
  options: ChatModelToolOptions,
  signal: AbortSignal,
) {
  const results = [];
  for (const [index, query] of queries.entries()) {
    signal.throwIfAborted();
    const tools = await options.authorizeModelCall(index, signal);
    if (!safeNames.has(query.name) || !tools.some((t) => t.name === query.name))
      throw new ForbiddenException("当前无权重新查询");
    const result = await options.executeTool(query.name, query.input, `replay-${index}`, signal);
    results.push({ query, result });
  }
  return results;
}

/** 调用方已锁定并验证会话；来源与原问题仍分别限制在该会话内。 */
export async function replaySource(
  tx: AppDbTransaction,
  owner: ChatOwner,
  conversationId: string,
  sourceId: string,
) {
  const [source] = await tx
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.id, sourceId),
        eq(messages.role, "assistant"),
        eq(messages.status, "completed"),
      ),
    );
  if (
    !source?.originQuestionId ||
    !source.readQueries ||
    source.containsContact ||
    !owner.viewer ||
    !canReadReply(owner.viewer, source.requiredPermissions)
  )
    throw new NotFoundException("该回复不可重新生成");
  const [question] = await tx
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.id, source.originQuestionId),
        eq(messages.role, "user"),
      ),
    );
  if (!question || !canReadReply(owner.viewer, question.requiredPermissions))
    throw new NotFoundException("原问题不存在");
  return { source, question, queries: source.readQueries };
}
