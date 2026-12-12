import { Logger } from "@nestjs/common";
import type { LoggingConfig } from "../../config/logging-config.js";
import { requestContext } from "../request-context/request-context.js";
import type { Outcome, RawEvent } from "./log-event.js";
import { modelRequest, observeModelResponse } from "./model-http-body.js";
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
  body?: unknown,
) {
  return requestContext.withChildSpan("http", async (span) => {
    const startedAt = Date.now(),
      start = performance.now();
    const capture =
      policy.LOG_REDACTION_ENABLED === false &&
      policy.LOG_PAYLOAD_MODE === "detail" &&
      policy.LOG_AI_CONTENT_ENABLED;
    let response: Response | undefined, error: unknown;
    try {
      response = await work();
    } catch (reason) {
      error = reason;
      throw reason;
    } finally {
      const durationMs = performance.now() - start;
      const statusCode = response?.status;
      const outcome = response
        ? response.status >= 400
          ? "failed"
          : "completed"
        : failure(signal);
      const request = capture && policy.LOG_REQUEST_BODY_ENABLED ? modelRequest(body) : undefined;
      const finish = (value?: unknown, truncated?: boolean) =>
        publish(
          {
            ...span,
            service: "model-api",
            startedAt,
            durationMs,
            statusCode,
            outcome,
            error,
            exceptional: outcome === "failed",
            slow: durationMs > policy.LOG_SLOW_HTTP_MS,
            request,
            response: value,
            responseTruncated: truncated,
          },
          policy,
        );
      if (response && capture && policy.LOG_RESPONSE_BODY_ENABLED)
        response = observeModelResponse(response, policy.LOG_HTTP_MAX_KB, finish);
      else finish();
    }
    return response;
  });
}
export function observeTool<T>(
  name: string,
  policy: LoggingConfig,
  signal: AbortSignal,
  work: () => Promise<T>,
  input?: unknown,
) {
  return requestContext.withChildSpan("tool", async (span) => {
    const startedAt = Date.now(),
      start = performance.now();
    let error: unknown,
      outcome: Outcome = "completed",
      result: T | undefined;
    try {
      result = await work();
      return result;
    } catch (reason) {
      error = reason;
      outcome = failure(signal);
      throw reason;
    } finally {
      const durationMs = performance.now() - start;
      publish(
        {
          ...span,
          service: name,
          startedAt,
          durationMs,
          outcome,
          error,
          exceptional: outcome === "failed",
          slow: durationMs > policy.LOG_SLOW_HTTP_MS,
          ...(policy.LOG_REDACTION_ENABLED === false ? { request: input, response: result } : {}),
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
                    : (text + (text ? " " : "") + item.slice(0, limit - text.length)).slice(
                        0,
                        limit,
                      ),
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
