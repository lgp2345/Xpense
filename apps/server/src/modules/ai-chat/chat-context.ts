import type { ChatMessage } from "@xpense/shared";
import type { ModelMessage } from "./chat-model.js";
import {
  type ChatReplyAccess,
  type ChatReplyAuthContext,
  canReadReply,
  mergeChatReplyAccess,
} from "./chat-reply-access.js";

import { isExplicitContactFollowUp } from "./rental-contact-access.js";

type ContextRow = Pick<ChatMessage, "role" | "content" | "status"> &
  ChatReplyAccess & {
    selection: unknown;
    id?: string;
    originQuestionId?: string | null;
    sourceMessageId?: string | null;
  };

/** 按完整问答裁剪，权限随入选的答复传递。只有紧邻的上一轮能提供消歧候选。 */
export function selectChatContext(
  rows: readonly ContextRow[],
  question: string,
  auth: ChatReplyAuthContext,
) {
  const turns: { question: string; reply: ContextRow }[] = [];
  let pending: string | undefined;
  let latest: ContextRow | undefined;
  const questions = new Map(
    rows.filter((row) => row.role === "user" && row.id).map((row) => [row.id, row.content]),
  );
  for (const row of rows) {
    if (row.sourceMessageId)
      pending = row.originQuestionId ? questions.get(row.originQuestionId) : undefined;
    if (row.role === "user") {
      pending = row.content;
    } else if (pending !== undefined && row.status === "completed") {
      latest = row;
      if (!row.containsContact && canReadReply(auth, row.requiredPermissions)) {
        turns.push({ question: pending, reply: row });
      }
      pending = undefined;
    }
  }
  let remaining = 32768 - Buffer.byteLength(question);
  const messages: ModelMessage[] = [{ role: "user", content: question }];
  const dependencies: ChatReplyAccess[] = [];
  let selection: unknown = null;
  // 联系方式正文始终排除。明确追问只使用目标标识，重新读取时再标记新联系方式。
  if (
    pending === undefined &&
    latest?.containsContact &&
    latest.selection &&
    canReadReply(auth, latest.requiredPermissions) &&
    isExplicitContactFollowUp(question)
  ) {
    selection = latest.selection;
    dependencies.push({ requiredPermissions: latest.requiredPermissions, containsContact: false });
  }
  for (const turn of turns.reverse()) {
    remaining -= Buffer.byteLength(turn.question) + Buffer.byteLength(turn.reply.content) + 32;
    if (remaining < 0) break;
    messages.unshift(
      { role: "user", content: turn.question },
      { role: "assistant", content: turn.reply.content },
    );
    dependencies.push(turn.reply);
    if (turn.reply === latest && pending === undefined) selection = turn.reply.selection;
  }
  return { messages, access: mergeChatReplyAccess(...dependencies), selection };
}
