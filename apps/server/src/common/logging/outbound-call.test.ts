import { Logger } from "@nestjs/common";
import { afterEach, expect, it, vi } from "vitest";
import { parseLoggingConfig } from "../../config/logging-config.js";
import { requestContext } from "../request-context/request-context.js";
import { observeModel, observeOutbound } from "./outbound-call.js";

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
