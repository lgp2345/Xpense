import { expect, it } from "vitest";

import { chatConversations } from "../../db/schema/ai-chat.js";
import { ChatGenerationRepository } from "./chat-generation.repository.js";

it("retries with only history before the original question, retaining its earlier selection", async () => {
  const conversationId = "conversation-1";
  const originalQuestion = {
    id: "question-2",
    conversationId,
    sequence: 3,
    clientRequestId: "request-2",
    role: "user",
    status: "completed",
    content: "查刚才选中的房间",
  };
  const oldSelection = { kind: "space", candidates: [{ id: "space-1", label: "A 栋 302" }] };
  const rows = [
    {
      id: "reply-2",
      conversationId,
      sequence: 4,
      role: "assistant",
      status: "failed",
      content: "失败前的部分回复",
      selection: { kind: "contact", candidates: [{ tenantName: "不应进入历史" }] },
    },
    originalQuestion,
    {
      id: "reply-1",
      conversationId,
      sequence: 2,
      role: "assistant",
      status: "completed",
      content: "有一个候选房间",
      selection: oldSelection,
    },
    {
      id: "question-1",
      conversationId,
      sequence: 1,
      role: "user",
      status: "completed",
      content: "搜索 A 栋 302",
      selection: null,
    },
  ];
  let messageSelectCount = 0;
  const tx = {
    select: () => ({
      from: (table: unknown) => ({
        where: () => {
          if (table === chatConversations) {
            return { for: async () => [{ id: conversationId }] };
          }
          messageSelectCount += 1;
          if (messageSelectCount === 1) return Promise.resolve([]);
          return {
            orderBy: () => ({
              limit: async (count: number) => (count === 100 ? rows : [originalQuestion]),
            }),
          };
        },
      }),
    }),
    update: () => ({ set: () => ({ where: async () => [] }) }),
    insert: () => ({
      values: (value: { role: string }) =>
        value.role === "assistant"
          ? { returning: async () => [{ id: "retry-reply" }] }
          : Promise.resolve([]),
    }),
  };

  const result = await new ChatGenerationRepository({} as never).reserve(
    tx as never,
    { userId: "user-1", space: "personal", organizationId: null },
    {
      space: "personal",
      conversationId,
      clientRequestId: "retry-request",
      retryMessageId: "reply-2",
    },
  );

  expect(result).toMatchObject({
    kind: "new",
    question: "查刚才选中的房间",
    history: [
      { sequence: 1, content: "搜索 A 栋 302", selection: null },
      { sequence: 2, content: "有一个候选房间", selection: oldSelection },
    ],
  });
});
