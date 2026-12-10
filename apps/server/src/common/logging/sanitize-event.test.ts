import { expect, it, vi } from "vitest";
import { parseLoggingConfig } from "../../config/logging-config.js";
import type { RawEvent } from "./log-event.js";
import { preview, sanitizeEvent } from "./sanitize-event.js";

const policy = parseLoggingConfig({ NODE_ENV: "development" }, "api");
const base: RawEvent = {
  kind: "request",
  requestId: "r",
  traceId: "t",
  spanId: "s",
  parentSpanId: null,
  startedAt: 0,
  durationMs: 2,
  outcome: "completed",
  exceptional: false,
  slow: false,
};
it("仅保留允许的字段，不调用访问器和序列化方法", () => {
  const read = vi.fn(() => "sentinel");
  const input = {
    page: 2,
    PaSsWoRd: "sentinel",
    url: "https://example.test/?key=sentinel",
    sql: "select 'sentinel'",
    messages: ["sentinel"],
    file: Buffer.from("sentinel"),
    toJSON: read,
    get total() {
      return read();
    },
    items: [{ pageSize: 5, token: "sentinel" }],
  };
  Object.assign(input, { data: input });
  const event = sanitizeEvent(
    {
      ...base,
      request: input,
      response: input,
      error: new Error("sentinel", { cause: new Error("sentinel") }),
    },
    policy,
  );
  expect(event.request).toMatchObject({
    state: "captured",
    value: { page: 2, items: [{ pageSize: 5 }] },
  });
  expect(JSON.stringify(event)).not.toContain("sentinel");
  expect(read).not.toHaveBeenCalled();
});
it("摘要模式和关闭 AI 内容时禁用预览", () => {
  expect(
    sanitizeEvent({ ...base, request: { page: 1 } }, parseLoggingConfig({}, "api")).request.state,
  ).toBe("disabled");
  expect(
    sanitizeEvent(
      { ...base, kind: "ai", response: { content: "sentinel" } },
      { ...policy, LOG_AI_CONTENT_ENABLED: false },
    ).response.state,
  ).toBe("disabled");
  expect(sanitizeEvent(base, policy).response.state).toBe("missing");
});
it("按 UTF-8 截断，保留清洗后的原始长度", () => {
  const result = preview("😀".repeat(400), 1);
  expect(result).toMatchObject({ truncated: true, originalBytes: 1602 });
  if (result.state !== "captured") throw Error();
  expect(String(result.value)).not.toContain("�");
  expect(Buffer.byteLength(String(result.value))).toBeLessThanOrEqual(1024);
});
