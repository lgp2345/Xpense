import { Logger } from "@nestjs/common";
import { afterEach, expect, it, vi } from "vitest";
import { createTestApp } from "../../test/create-test-app.js";
import { CHAT_MODEL, type ChatModel } from "./chat-model.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  "true",
  "false",
])("streams from the configured API base path with thinking disabled, redaction %s", async (redact) => {
  vi.stubEnv("LOG_REDACTION_ENABLED", redact);
  vi.stubEnv("LOG_PAYLOAD_MODE", "detail");
  vi.stubEnv("LOG_AI_CONTENT_ENABLED", "true");
  vi.stubEnv("LOG_REQUEST_BODY_ENABLED", "true");
  vi.stubEnv("LOG_RESPONSE_BODY_ENABLED", "true");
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
    const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
    const model = app.get<ChatModel>(CHAT_MODEL);
    model.ready();
    const chunks = [];
    for await (const chunk of model.stream(
      [{ role: "user", content: "测试" }],
      new AbortController().signal,
    ))
      chunks.push(chunk);
    expect(chunks.join("")).toBe("你好");
    const events = log.mock.calls.map(([value]) => value);
    if (redact === "false") {
      expect(events).toContainEqual(
        expect.objectContaining({
          kind: "http",
          request: expect.objectContaining({
            value: expect.objectContaining({ messages: [{ role: "user", content: "测试" }] }),
          }),
          response: expect.objectContaining({ value: "你好" }),
        }),
      );
      expect(events).toContainEqual(
        expect.objectContaining({
          kind: "ai",
          request: expect.objectContaining({ value: "测试" }),
          response: expect.objectContaining({ value: "你好" }),
        }),
      );
    } else expect(JSON.stringify(events)).not.toContain("测试");
    expect(JSON.stringify(events)).not.toContain("test-only");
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

it("普通流从厂商原始 usage 区分总量与缺失分项", async () => {
  vi.stubEnv("OPEN_API_KEY", "test-only");
  vi.stubEnv("OPEN_API_BASE_URL", "https://chat.example.test/v1");
  vi.stubEnv("OPEN_API_MODEL", "sample");
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        'data: {"choices":[{"index":0,"delta":{"content":"答"},"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":{"total_tokens":12000}}\n\ndata: [DONE]\n\n',
        { headers: { "content-type": "text/event-stream" } },
      ),
  );
  const { app } = await createTestApp();
  try {
    const usage = vi.fn();
    const model = app.get<ChatModel>(CHAT_MODEL);
    const chunks: string[] = [];
    for await (const part of model.stream(
      [{ role: "user", content: "提问" }],
      new AbortController().signal,
      { usage },
    ))
      chunks.push(part);
    expect(chunks.join("")).toBe("答");
    expect(usage).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ input: null, output: null, total: 12000n }),
    );
  } finally {
    await app.close();
  }
});
