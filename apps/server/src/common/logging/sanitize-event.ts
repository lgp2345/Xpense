import { types } from "node:util";
import type { LoggingConfig } from "../../config/logging-config.js";
import { businessPayload } from "./business-payload.js";
import type { Preview, RawEvent, SafeEvent } from "./log-event.js";
import { safeError } from "./safe-error.js";
import { sqlTemplate } from "./sql-template.js";

export function preview(value: unknown, kb: number): Preview {
  if (value === undefined) return { state: "missing" };
  const bytes = Buffer.from(JSON.stringify(value));
  const limit = kb * 1024;
  if (bytes.length <= limit)
    return { state: "captured", value, truncated: false, originalBytes: bytes.length };
  let end = limit;
  while (((bytes[end] ?? 0) & 192) === 128) end--;
  return {
    state: "captured",
    value: bytes.toString("utf8", 0, end),
    truncated: true,
    originalBytes: bytes.length,
  };
}

const numbers = [
  "page",
  "pageSize",
  "total",
  "count",
  "size",
  "durationMs",
  "statusCode",
  "inputTokens",
  "outputTokens",
];
const nested = ["query", "body", "data", "items", "pagination"];
function project(input: unknown): unknown {
  const seen = new WeakSet<object>();
  let remaining = 1024;
  function visit(value: unknown, depth: number): unknown {
    if (
      value === null ||
      typeof value !== "object" ||
      types.isProxy(value) ||
      ArrayBuffer.isView(value)
    )
      return null;
    if (seen.has(value) || depth > 8 || --remaining < 0) return null;
    seen.add(value);
    const read = (key: string): unknown => Object.getOwnPropertyDescriptor(value, key)?.value;
    if (Array.isArray(value)) {
      const result: unknown[] = [];
      for (let i = 0; i < value.length && remaining > 0 && i < 100; i++)
        result.push(visit(read(String(i)), depth + 1));
      return result;
    }
    const result: Record<string, unknown> = {};
    for (const key of numbers) {
      const n = read(key);
      if (typeof n === "number" && Number.isFinite(n)) result[key] = n;
    }
    for (const key of nested) {
      const child = read(key);
      if (child !== undefined) result[key] = visit(child, depth + 1);
    }
    return result;
  }
  return visit(input, 0);
}

const sanitized = new WeakSet<object>();
export function isSafeEvent(value: unknown): value is SafeEvent {
  return typeof value === "object" && value !== null && sanitized.has(value);
}

/** 仅从内部事件复制明确许可的元数据。未知正文按结构摘要处理，不调用业务对象的序列化方法。 */
export function sanitizeEvent(raw: RawEvent, policy: LoggingConfig): SafeEvent {
  const {
    kind,
    requestId,
    traceId,
    spanId,
    parentSpanId,
    startedAt,
    durationMs,
    outcome,
    statusCode,
    exceptional,
    slow,
  } = raw;
  function body(direction: "request" | "response"): Preview {
    if (kind === "sql" && direction === "request") {
      return typeof raw.request === "string"
        ? preview(
            {
              statement: sqlTemplate(raw.request),
              parameters: policy.LOG_SQL_PARAMS ? "missing" : "disabled",
            },
            policy.LOG_SQL_MAX_KB,
          )
        : { state: "missing" };
    }
    const ai = kind === "ai" || kind === "tool";
    const chat =
      ai ||
      (kind === "http" && raw.service === "model-api") ||
      (kind === "request" && /(?:^|\/)ai-chat(?:\/|$)/.test(raw.route ?? ""));
    const enabled =
      direction === "request" ? policy.LOG_REQUEST_BODY_ENABLED : policy.LOG_RESPONSE_BODY_ENABLED;
    if (
      policy.LOG_PAYLOAD_MODE !== "detail" ||
      !enabled ||
      (chat && !policy.LOG_AI_CONTENT_ENABLED) ||
      (kind === "request" &&
        policy.LOG_REDACTION_ENABLED === false &&
        /(?:^|\/)(?:auth|platform\/logs)(?:\/|$)|^\[unmatched\]$/.test(raw.route ?? "")) ||
      (kind === "sql" && !policy.LOG_SQL_PARAMS)
    )
      return { state: "disabled" };
    const kb = ai
      ? policy.LOG_AI_MAX_KB
      : kind === "http"
        ? policy.LOG_HTTP_MAX_KB
        : kind === "sql"
          ? policy.LOG_SQL_MAX_KB
          : direction === "request"
            ? policy.LOG_REQUEST_MAX_KB
            : policy.LOG_RESPONSE_MAX_KB;
    if (policy.LOG_REDACTION_ENABLED === false && kind !== "sql") {
      const value = preview(businessPayload(raw[direction]), kb);
      if (direction === "response" && raw.responseTruncated)
        return {
          state: "captured",
          value: value.state === "captured" ? value.value : null,
          truncated: true,
          originalBytes: null,
        };
      return value;
    }
    if (kind === "ai" && typeof raw[direction] === "string") {
      const text = raw[direction] as string;
      // 只展示已许可的业务词，其余连续自由文本统一遮盖。
      const safe = text
        .replace(
          /(查询|合同|房源|账单|租金|收款|退款|押金|结算|到期|欠费|出租|空置|预览|统计|收入|支出|你好|谢谢|[，。？！、 ])|[\s\S]/gu,
          (_part, allowed: string | undefined) => allowed ?? "•",
        )
        .replace(/•+/gu, "[已隐藏]");
      const value = preview(safe, kb);
      if (Buffer.byteLength(text) > kb * 1024 && value.state === "captured")
        return { ...value, truncated: true, originalBytes: null };
      return value;
    }
    return raw[direction] === undefined
      ? { state: "missing" }
      : preview(project(raw[direction]), kb);
  }
  const { userId, organizationId, space, service, model, firstTokenMs, inputTokens, outputTokens } =
    raw;
  const event: SafeEvent = {
    finishReason: raw.finishReason,
    userId,
    organizationId,
    space,
    service,
    model,
    firstTokenMs,
    inputTokens,
    outputTokens,
    ...(raw.method ? { method: raw.method } : {}),
    ...(raw.route ? { route: raw.route } : {}),
    kind,
    requestId,
    traceId,
    spanId,
    parentSpanId,
    startedAt,
    durationMs,
    outcome,
    ...(statusCode === undefined ? {} : { statusCode }),
    exceptional,
    slow,
    request: body("request"),
    response: body("response"),
    ...(raw.error === undefined
      ? {}
      : { diagnostic: preview(safeError(raw.error), policy.LOG_STACK_MAX_KB) }),
  };
  sanitized.add(event);
  return event;
}
