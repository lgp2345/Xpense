import { Logger } from "@nestjs/common";
import type { LoggingConfig } from "../../config/logging-config.js";
import { requestContext } from "../request-context/request-context.js";
import type { Outcome, RawEvent } from "./log-event.js";
import { sanitizeEvent } from "./sanitize-event.js";

const logger = new Logger("Outbound");
function publish(raw: RawEvent, policy: LoggingConfig) {
  const event = sanitizeEvent(raw, policy);
  if (event.exceptional) logger.error(event);
  else if (event.slow || event.outcome === "aborted") logger.warn(event);
  else logger.log(event);
}
function failure(signal: AbortSignal | undefined): Outcome {
  return signal?.aborted && signal.reason?.name !== "TimeoutError" ? "aborted" : "failed";
}

/** 每次实际传输单独计时。SDK 的响应流由调用者消费，传输节点只计至响应头。 */
export function observeOutbound(
  policy: LoggingConfig,
  signal: AbortSignal | undefined,
  work: () => Promise<Response>,
) {
  return observeCall("http", "model-api", policy, signal, work, (value) => value.status);
}
export function observeTool<T>(
  name: string,
  policy: LoggingConfig,
  signal: AbortSignal,
  work: () => Promise<T>,
) {
  return observeCall("tool", name, policy, signal, work, () => undefined);
}
function observeCall<T>(
  kind: "http" | "tool",
  service: string,
  policy: LoggingConfig,
  signal: AbortSignal | undefined,
  work: () => Promise<T>,
  status: (value: T) => number | undefined,
) {
  return requestContext.withChildSpan(kind, async (span) => {
    const startedAt = Date.now(),
      start = performance.now();
    let statusCode: number | undefined,
      error: unknown,
      outcome: Outcome = "completed";
    try {
      const value = await work();
      statusCode = status(value);
      if (statusCode !== undefined && statusCode >= 400) outcome = "failed";
      return value;
    } catch (reason) {
      error = reason;
      outcome = failure(signal);
      throw reason;
    } finally {
      const durationMs = performance.now() - start;
      publish(
        {
          ...span,
          service,
          startedAt,
          durationMs,
          statusCode,
          outcome,
          error,
          exceptional: outcome === "failed",
          slow: durationMs > policy.LOG_SLOW_HTTP_MS,
        },
        policy,
      );
    }
  });
}
type Chunk = {
  text: string;
  response_metadata?: Record<string, unknown>;
  usage_metadata?: { input_tokens: number; output_tokens: number };
};

/** 创建流、读取每块和提前关闭都回到同一模型节点，调用方消费时恢复父上下文。 */
export async function* observeModel<T extends Chunk>(
  policy: LoggingConfig,
  model: string | undefined,
  signal: AbortSignal,
  open: () => Promise<AsyncIterable<T>>,
  inputs: readonly string[] = [],
): AsyncGenerator<T> {
  const span = requestContext.withChildSpan("ai", (value) => value);
  const startedAt = Date.now(),
    start = performance.now();
  let firstTokenMs: number | undefined, usage: Chunk["usage_metadata"], error: unknown;
  let outcome: Outcome = "aborted";
  let finishReason: string | undefined,
    output = "";
  const limit = policy.LOG_AI_MAX_KB * 1024 + 1;
  const capture = policy.LOG_AI_CONTENT_ENABLED && policy.LOG_PAYLOAD_MODE === "detail";
  try {
    const iterator = await requestContext.resume(span, async () =>
      (await open())[Symbol.asyncIterator](),
    );
    try {
      while (true) {
        const next = await requestContext.resume(span, () => iterator.next());
        if (next.done) {
          outcome = signal.aborted ? failure(signal) : "completed";
          break;
        }
        const chunk = next.value;
        if (chunk.text.trim() && firstTokenMs === undefined)
          firstTokenMs = performance.now() - start;
        const reason = chunk.response_metadata?.finish_reason;
        if (
          typeof reason === "string" &&
          ["stop", "length", "tool_calls", "content_filter"].includes(reason)
        )
          finishReason = reason;
        if (capture && policy.LOG_RESPONSE_BODY_ENABLED && output.length < limit)
          output += chunk.text.slice(0, limit - output.length);
        usage = chunk.usage_metadata ?? usage;
        yield chunk;
      }
    } finally {
      if (outcome !== "completed") await requestContext.resume(span, () => iterator.return?.());
    }
  } catch (reason) {
    error = reason;
    outcome = failure(signal);
    throw reason;
  } finally {
    const durationMs = performance.now() - start;
    publish(
      {
        ...span,
        startedAt,
        durationMs,
        model,
        finishReason,
        request:
          capture && policy.LOG_REQUEST_BODY_ENABLED
            ? inputs.reduce(
                (text, item) =>
                  text.length >= limit
                    ? text
                    : (text + " " + item.slice(0, limit - text.length)).slice(0, limit),
                "",
              )
            : undefined,
        response: capture ? output : undefined,
        service: "model-api",
        firstTokenMs,
        inputTokens: usage?.input_tokens,
        outputTokens: usage?.output_tokens,
        outcome,
        error,
        exceptional: outcome === "failed",
        slow:
          durationMs > policy.LOG_SLOW_AI_TOTAL_MS ||
          (firstTokenMs ?? 0) > policy.LOG_SLOW_AI_FIRST_TOKEN_MS,
      },
      policy,
    );
  }
}
