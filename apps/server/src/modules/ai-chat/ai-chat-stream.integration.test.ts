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
