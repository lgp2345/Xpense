import { Logger } from "@nestjs/common";
import { afterEach, expect, it, vi } from "vitest";
import { parseLoggingConfig } from "../../config/logging-config.js";
import { requestContext } from "../request-context/request-context.js";
import { observeModel, observeOutbound, observeTool } from "./outbound-call.js";

const policy = parseLoggingConfig({}, "api");
afterEach(() => vi.restoreAllMocks());
it("模型只结算一次，外调各次独立且归属同一模型，首字跳过空块", async () => {
  const events: unknown[] = [];
  for (const level of ["log", "error", "warn"] as const)
    vi.spyOn(Logger.prototype, level).mockImplementation((value) => {
      events.push(value);
    });
  const signal = new AbortController().signal;
  async function* chunks() {
    for (const status of [429, 200])
      await observeOutbound(policy, signal, () =>
        Promise.resolve(new Response("sentinel", { status })),
      );
    yield { text: "" };
    yield { text: "sentinel", usage_metadata: { input_tokens: 3, output_tokens: 2 } };
  }
  await requestContext.run("r", async () => {
    for await (const chunk of observeModel(policy, "demo", signal, () => Promise.resolve(chunks())))
      expect(chunk).toBeDefined();
  });
  expect(events).toHaveLength(3);
  expect(events[2]).toMatchObject({
    kind: "ai",
    firstTokenMs: expect.any(Number),
    inputTokens: 3,
    outputTokens: 2,
  });
  expect(events[0]).toMatchObject({ exceptional: true, statusCode: 429 });
  for (const event of events.slice(0, 2))
    expect(event).toMatchObject({ parentSpanId: (events[2] as { spanId: string }).spanId });
  expect(JSON.stringify(events)).not.toContain("sentinel");
});
it("取消和超时保留原异常", async () => {
  const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
  const error = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
  for (const reason of [
    new DOMException("cancel", "AbortError"),
    new DOMException("timeout", "TimeoutError"),
  ]) {
    await expect(
      observeOutbound(policy, AbortSignal.abort(reason), async () => {
        throw reason;
      }),
    ).rejects.toBe(reason);
  }
  expect(warn).toHaveBeenCalledOnce();
  expect(error).toHaveBeenCalledOnce();
});
it("详细模式记录有界的对话摘要、完成原因，未知自由文本不落盘", async () => {
  const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
  async function* chunks() {
    yield { text: "查询账单 sentinel", response_metadata: { finish_reason: "stop" } };
  }
  for await (const part of observeModel(
    parseLoggingConfig({ NODE_ENV: "development" }, "api"),
    "demo",
    new AbortController().signal,
    async () => chunks(),
    ["查询合同"],
  ))
    expect(part.text).toContain("sentinel");
  expect(log.mock.calls[0]?.[0]).toMatchObject({
    finishReason: "stop",
    request: { state: "captured" },
    response: { state: "captured" },
  });
  expect(JSON.stringify(log.mock.calls)).not.toContain("sentinel");
});

const detail = parseLoggingConfig(
  { NODE_ENV: "development", LOG_REDACTION_ENABLED: "false" },
  "api",
);
it("工具和模型 HTTP 记录业务正文，原始响应仍可正常读取", async () => {
  const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
  const signal = new AbortController().signal;
  const result = { rent: 123, apiKey: "sentinel" };
  expect(
    await observeTool("bills", detail, signal, async () => result, {
      room: "101",
      password: "sentinel",
    }),
  ).toBe(result);
  expect(log.mock.calls[0]?.[0]).toMatchObject({
    request: { value: { room: "101" } },
    response: { value: { rent: 123 } },
  });
  const response = await observeOutbound(
    detail,
    signal,
    async () => Response.json(result),
    JSON.stringify({ messages: [{ role: "user", content: "你好" }], token: "sentinel" }),
  );
  expect(await response.json()).toEqual(result);
  expect(log.mock.calls[1]?.[0]).toMatchObject({
    request: { value: { messages: [{ content: "你好" }] } },
    response: { value: { rent: 123 } },
  });
  expect(JSON.stringify(log.mock.calls)).not.toContain("sentinel");
});
it("流式传输按原样返回，合并片段再检查凭证，只记录一次", async () => {
  const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
  const data = [sseText("本月租金"), sseText(" 500 元"), "data: [DONE]\n\n"].join("");
  const response = await observeOutbound(
    detail,
    undefined,
    async () => new Response(data, { headers: { "content-type": "text/event-stream" } }),
  );
  expect(await response.text()).toBe(data);
  expect(log).toHaveBeenCalledOnce();
  expect(JSON.stringify(log.mock.calls)).toContain("本月租金 500 元");
});

it("分片的敏感文本不能进入日志，原始流仍正常消费", async () => {
  const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
  const pieces = ["pass", "word=sentinel"].map(sseText);
  const stream = new ReadableStream({
    start(controller) {
      for (const piece of pieces) controller.enqueue(new TextEncoder().encode(piece));
      controller.close();
    },
  });
  const response = await observeOutbound(
    detail,
    undefined,
    async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
  );
  expect(await response.text()).toBe(pieces.join(""));
  expect(log).toHaveBeenCalledOnce();
  expect(JSON.stringify(log.mock.calls)).not.toContain("sentinel");
});
it("关闭 AI 时不消费响应，启用时取消透传且只结算一次", async () => {
  const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
  for (const enabled of [true, false]) {
    const cancel = vi.fn();
    const source = new Response(new ReadableStream({ cancel }), {
      headers: { "content-type": "text/event-stream" },
    });
    const result = await observeOutbound(
      { ...detail, LOG_AI_CONTENT_ENABLED: enabled },
      undefined,
      async () => source,
      '{"ask":"sentinel"}',
    );
    if (!enabled) expect(result).toBe(source);
    await result.body?.cancel();
    expect(cancel).toHaveBeenCalledOnce();
  }
  expect(log).toHaveBeenCalledTimes(2);
  expect(log.mock.calls[1]?.[0]).toMatchObject({
    request: { state: "disabled" },
    response: { state: "disabled" },
  });
});
it("模型 HTTP 排除系统提示和工具定义，超限响应只保留截断预览", async () => {
  const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
  const text = "业务".repeat(1200);
  const response = await observeOutbound(
    { ...detail, LOG_HTTP_MAX_KB: 1 },
    undefined,
    async () => new Response(text),
    JSON.stringify({
      tools: [{ description: "sentinel" }],
      messages: [
        { role: "system", content: "sentinel" },
        { role: "user", content: "查看账单" },
      ],
    }),
  );
  expect(await response.text()).toBe(text);
  expect(log.mock.calls[0]?.[0]).toMatchObject({
    request: { value: { messages: [{ content: "查看账单" }] } },
    response: { state: "captured", truncated: true },
  });
  expect(JSON.stringify(log.mock.calls)).not.toContain("sentinel");
});

function sseText(content: string) {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
}
