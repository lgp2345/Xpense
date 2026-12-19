import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { login, TEST_PHONES } from "../../test/auth-test-helpers.js";
import { createTestApp } from "../../test/create-test-app.js";
import { ChatGenerationRepository } from "./chat-generation.repository.js";
import { CHAT_MODEL, type ChatModel } from "./chat-model.js";

it("delivers model text as NDJSON and saves the final text", async () => {
  const { app } = await createTestApp();
  try {
    const model = app.get<ChatModel>(CHAT_MODEL),
      repo = app.get(ChatGenerationRepository);
    vi.spyOn(model, "ready").mockImplementation(() => {});
    vi.spyOn(model, "stream").mockImplementation(async function* () {
      yield "你";
      yield "好";
    });
    const id = randomUUID(),
      conversationId = randomUUID(),
      clientRequestId = randomUUID();
    vi.spyOn(repo, "reserve").mockResolvedValue({
      kind: "new",
      message: { id },
      question: "你好",
      history: [],
    });
    const save = vi.spyOn(repo, "save").mockResolvedValue();
    const { accessToken } = await login(app, TEST_PHONES.viewer);
    const response = await app.inject({
      method: "POST",
      url: "/api/ai-chat/messages/send",
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { conversationId, clientRequestId, space: "personal", text: "你好" },
    });
    expect(response.statusCode).toBe(200);
    expect(
      response.body
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line)),
    ).toEqual([
      { type: "start", conversationId, clientRequestId, messageId: id },
      { type: "delta", text: "你" },
      { type: "delta", text: "好" },
      { type: "end", status: "completed" },
    ]);
    expect(save).toHaveBeenLastCalledWith(id, "你好", "completed");
  } finally {
    await app.close();
  }
});

it.each([
  "completed",
  "failed",
  "interrupted",
] as const)("重放 %s 回复时重新裁剪正文，且不再次调用模型", async (status) => {
  const { app } = await createTestApp();
  try {
    const model = app.get<ChatModel>(CHAT_MODEL);
    const repo = app.get(ChatGenerationRepository);
    vi.spyOn(model, "ready").mockImplementation(() => {});
    const stream = vi.spyOn(model, "streamWithTools");
    const conversationId = randomUUID(),
      clientRequestId = randomUUID();
    vi.spyOn(repo, "reserve").mockResolvedValue({
      kind: "replay",
      status,
      message: {
        id: randomUUID(),
        conversationId,
        clientRequestId,
        sequence: 2,
        role: "assistant",
        status,
        content: "受限账单金额",
        requiredPermissions: ["rental_bills:read"],
        containsContact: false,
        traceId: null,
        selection: null,
        terminationReason: null,
        originQuestionId: null,
        sourceMessageId: null,
        readQueries: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });
    const { accessToken } = await login(app, TEST_PHONES.viewer);
    const response = await app.inject({
      method: "POST",
      url: "/api/ai-chat/messages/send",
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { conversationId, clientRequestId, space: "organization", text: "重新查看" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("当前无权查看");
    expect(response.body).not.toContain("受限账单金额");
    expect(stream).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

it("继承历史权限写入失败时结束本轮，禁止输出依赖历史的正文", async () => {
  const { app } = await createTestApp();
  try {
    const model = app.get<ChatModel>(CHAT_MODEL);
    const repo = app.get(ChatGenerationRepository);
    vi.spyOn(model, "ready").mockImplementation(() => {});
    const stream = vi.spyOn(model, "streamWithTools");
    const conversationId = randomUUID(),
      clientRequestId = randomUUID(),
      id = randomUUID();
    const row = {
      conversationId,
      clientRequestId: randomUUID(),
      status: "completed" as const,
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
    vi.spyOn(repo, "reserve").mockResolvedValue({
      kind: "new",
      message: { id },
      question: "总结",
      history: [
        {
          ...row,
          id: randomUUID(),
          sequence: 1,
          role: "user",
          content: "查询房产",
          requiredPermissions: [],
        },
        {
          ...row,
          id: randomUUID(),
          sequence: 2,
          role: "assistant",
          content: "房产摘要",
          requiredPermissions: ["rental_properties:read"],
        },
      ],
    });
    const record = vi.spyOn(repo, "recordReplyAccess").mockRejectedValue(new Error("持久化失败"));
    const save = vi.spyOn(repo, "save").mockResolvedValue();
    const { accessToken } = await login(app, TEST_PHONES.viewer);
    const response = await app.inject({
      method: "POST",
      url: "/api/ai-chat/messages/send",
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { conversationId, clientRequestId, space: "organization", text: "总结" },
    });
    expect(record).toHaveBeenCalledWith(id, {
      requiredPermissions: ["rental_properties:read"],
      containsContact: false,
    });
    expect(stream).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith(id, "", "failed");
    expect(response.body).toContain('"status":"failed"');
    expect(response.body).not.toContain("房产摘要");
  } finally {
    await app.close();
  }
});
