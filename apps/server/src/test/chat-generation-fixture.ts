import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import type {
  ChatGenerationRepository,
  NewChatRun,
} from "../modules/ai-chat/chat-generation.repository.js";

type Row = NewChatRun["history"][number];
/** 单会话测试替身，仅模拟消息保存和重放。数据库归属和并发约束由 PostgreSQL 集成测试验证。 */
export function mockChatGenerationStorage(repo: ChatGenerationRepository) {
  const rows: Row[] = [];

  vi.spyOn(repo, "reserve").mockImplementation(async (_tx, _owner, input) => {
    const { conversationId, clientRequestId } = input;
    const old = rows.find((r) => r.role === "assistant" && r.clientRequestId === clientRequestId);
    if (old && old.status !== "generating")
      return { kind: "replay", message: old, status: old.status };
    const append = (role: Row["role"], content: string, status: Row["status"]) => {
      const row: Row = {
        conversationId,
        clientRequestId,
        id: randomUUID(),
        role,
        content,
        status,
        sequence: rows.length + 1,
        requiredPermissions: [],
        containsContact: false,
        traceId: null,
        selection: null,
        terminationReason: null,
        originQuestionId: null,
        sourceMessageId: null,
        readQueries: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      rows.push(row);
      return row;
    };
    const question =
      "text" in input
        ? append("user", input.text, "completed")
        : rows.findLast((r) => r.role === "user");
    if (!question) throw Error("缺少原问题");
    return {
      kind: "new",
      question: question.content,
      history: rows.slice(0, question.sequence - 1),
      message: append("assistant", "", "generating"),
    };
  });
  function reply(id: string) {
    const row = rows.find((r) => r.id === id);
    if (!row) throw Error("未预留回复");
    return row;
  }
  vi.spyOn(repo, "recordReplyAccess").mockImplementation(async (id, access, selection) => {
    Object.assign(reply(id), access, { selection: selection ?? null });
  });
  vi.spyOn(repo, "save").mockImplementation(async (id, content, status) => {
    Object.assign(reply(id), { content, status });
  });
  return rows;
}
