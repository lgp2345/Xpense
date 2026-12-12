import { expect, it } from "vitest";
import { type ChatMessage, chatBlockSchema } from "./ai-chat.js";

it("保留旧消息且不接受模型提供的执行指令", () => {
  const old: ChatMessage = {
    id: "a",
    sequence: 1,
    role: "assistant",
    status: "completed",
    clientRequestId: "b",
    content: "你好",
  };
  expect(old.blocks).toBeUndefined();
  expect(chatBlockSchema.safeParse({ type: "execute" }).success).toBe(false);
  expect(
    chatBlockSchema.safeParse({ type: "error", message: "失败", action: "confirm" }).success,
  ).toBe(false);
});
