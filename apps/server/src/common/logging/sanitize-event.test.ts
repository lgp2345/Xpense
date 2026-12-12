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

const detail = parseLoggingConfig(
  { NODE_ENV: "development", LOG_REDACTION_ENABLED: "false" },
  "api",
);
it("关闭脱敏后保留普通字段，过滤嵌套凭证、敏感数字、文本和不可安全读取的值", () => {
  const read = vi.fn(() => "sentinel");
  const data = {
    name: "南区",
    tags: ["已收", true, null],
    amountMinor: "9007199254740993",
    items: [
      {
        room: "A301",
        access_token: "sentinel",
        newPassword: "sentinel",
        bankCardNo: "sentinel",
        documentNumber: "sentinel",
        captchaCode: "sentinel",
        privateKey: "sentinel",
        apiKey: "sentinel",
      },
    ],
    nested: {
      note: "Authorization: Bearer sentinel",
      more: "验证码是 sentinel",
      db: "postgres://sentinel",
      value: "0000 0000 0000 0000",
      desc: "密码：sentinel",
      nested: '{"refreshToken":"sentinel"}',
    },
    toJSON: read,
    get field() {
      return read();
    },
    file: Buffer.from("sentinel"),
  };
  Object.assign(data, { cycle: data });
  const event = sanitizeEvent(
    {
      ...base,
      request: { query: { building: "A" }, body: data },
      response: { data },
      error: Error("sentinel"),
    },
    detail,
  );
  expect(event.request).toMatchObject({
    value: {
      query: { building: "A" },
      body: { name: "南区", tags: ["已收", true, null], items: [{ room: "A301" }] },
    },
  });
  expect(event.response).toMatchObject({ value: { data: { amountMinor: data.amountMinor } } });
  expect(JSON.stringify(event)).not.toMatch(/sentinel|0000 0000/);
  expect(read).not.toHaveBeenCalled();
});
it("聊天正文在入站、模型传输和工具节点均服从 AI 和方向开关", () => {
  for (const context of [
    { kind: "ai" },
    { kind: "http", service: "model-api" },
    { kind: "tool" },
    { kind: "request", route: "/api/ai-chat/messages/list" },
  ] as const) {
    const raw = { ...base, ...context, request: "租金多少", response: "本月应收 500 元" };
    expect(sanitizeEvent(raw, detail).response).toMatchObject({ value: raw.response });
    const off = sanitizeEvent(raw, { ...detail, LOG_AI_CONTENT_ENABLED: false });
    expect(off.request.state).toBe("disabled");
    expect(off.response.state).toBe("disabled");
    expect(sanitizeEvent(raw, { ...detail, LOG_RESPONSE_BODY_ENABLED: false }).response.state).toBe(
      "disabled",
    );
    expect(sanitizeEvent(raw, { ...detail, LOG_PAYLOAD_MODE: "summary" }).request.state).toBe(
      "disabled",
    );
  }
});
it("关闭脱敏不放开 SQL、认证正文和日志详情的二次采集", () => {
  for (const route of ["/api/auth/login", "/api/platform/logs/detail"]) {
    expect(
      JSON.stringify(
        sanitizeEvent(
          { ...base, route, request: { body: "sentinel" }, response: "sentinel" },
          detail,
        ),
      ),
    ).not.toContain("sentinel");
  }
  expect(
    JSON.stringify(sanitizeEvent({ ...base, kind: "sql", request: "select 'sentinel'" }, detail)),
  ).not.toContain("sentinel");
});
it("拒绝自由文本中的凭证和变体，保留普通业务描述及分页数据", () => {
  const event = sanitizeEvent(
    {
      ...base,
      request: {
        body: {
          room: "B101",
          page: 3,
          accessTokens: ["sentinel"],
          verify_code: "sentinel",
          sessionKey: "sentinel",
          passCode: "sentinel",
          jwt: "sentinel",
          list: [
            "access_key: sentinel",
            "api%5Fkey=sentinel",
            "JWT: sentinel",
            "短信校验码 sentinel",
            "带空格的卡号 0000 0000 0000 0000",
          ],
        },
      },
    },
    detail,
  );
  expect(event.request).toMatchObject({ value: { body: { room: "B101", page: 3 } } });
  expect(JSON.stringify(event)).not.toMatch(/sentinel|0000 0000/);
});
