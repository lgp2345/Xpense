import { afterEach, expect, it, vi } from "vitest";
import { createTestApp } from "../../test/create-test-app.js";
import { CHAT_MODEL, type ChatModel } from "./chat-model.js";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("streams from the configured API base path with thinking disabled", async () => {
  vi.stubEnv("OPEN_API_KEY", "test-only");
  vi.stubEnv("OPEN_API_BASE_URL", "https://chat.example.test/custom/v1");
  vi.stubEnv("OPEN_API_MODEL", "custom-chat");
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(new Request(input, init));
    const chunk = {
      choices: [{ index: 0, delta: { role: "assistant", content: "你好" }, finish_reason: "stop" }],
    };
    return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
      headers: { "Content-Type": "text/event-stream" },
    });
  });
  const { app } = await createTestApp();
  try {
    const model = app.get<ChatModel>(CHAT_MODEL);
    model.ready();
    const chunks = [];
    for await (const chunk of model.stream(
      [{ role: "user", content: "测试" }],
      new AbortController().signal,
    ))
      chunks.push(chunk);
    expect(chunks.join("")).toBe("你好");
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe("https://chat.example.test/custom/v1/chat/completions");
    expect(await requests[0]?.json()).toMatchObject({
      model: "custom-chat",
      stream: true,
      thinking: { type: "disabled" },
    });
  } finally {
    await app.close();
  }
});

it.each(["OPEN_API_BASE_URL", "OPEN_API_MODEL"])("拒绝使用缺少 %s 的聊天配置", async (key) => {
  vi.stubEnv("OPEN_API_KEY", "test-only");
  vi.stubEnv("OPEN_API_BASE_URL", "https://chat.example.test/v1");
  vi.stubEnv("OPEN_API_MODEL", "custom-chat");
  vi.stubEnv(key, undefined);
  const { app } = await createTestApp();
  try {
    expect(() => app.get<ChatModel>(CHAT_MODEL).ready()).toThrow("聊天服务尚未配置");
  } finally {
    await app.close();
  }
});
