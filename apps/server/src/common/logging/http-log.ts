import { Logger } from "@nestjs/common";
import type { NodeRequest, NodeResponse } from "@nestjs/platform-node";
import type { LoggingConfig } from "../../config/logging-config.js";
import type { SessionAuthContext } from "../auth/session-auth-context.js";
import { requestContext } from "../request-context/request-context.js";
import { safeError } from "./safe-error.js";
import { sanitizeEvent } from "./sanitize-event.js";

type Result = {
  omitBody?: boolean;
  stream?: "completed" | "failed" | "interrupted";
  error?: unknown;
  response?: unknown;
};
const pending = new WeakMap<object, Result>();
export function recordStreamOutcome(reply: object, status: "completed" | "failed" | "interrupted") {
  const result = pending.get(reply);
  if (result) result.stream = status;
}
const logger = new Logger("HttpRequest");
export function recordHttpFailure(request: object, error: unknown) {
  const result = pending.get(request);
  if (result) result.error = result.omitBody ? new Error("打印请求失败") : error;
  else if (!requestContext.currentSpan())
    logger.error({ event: "request.failed", error: safeError(error) });
}
export function recordHttpResponse(request: object, response: unknown) {
  const result = pending.get(request);
  if (result && !result.omitBody) result.response = response;
}
function printRoute(path: string) {
  return /(?:^|\/)print(?:\/|$)/i.test(path.split("?")[0] ?? "");
}
function excluded(path: string, policy: LoggingConfig) {
  const normalized = path.split("?")[0]?.replace(/\/+$/, "");
  return policy.LOG_EXCLUDE_PATHS.some((pattern) => {
    const prefix = pattern.replace(/\/\*\*$/, "").replace(/\/+$/, "");
    return (
      normalized === prefix || (pattern.endsWith("/**") && normalized?.startsWith(prefix + "/"))
    );
  });
}
export function observeHttp(request: NodeRequest, reply: NodeResponse, policy: LoggingConfig) {
  const span = requestContext.currentSpan();
  if (!span) return;
  const startedAt = Date.now(),
    start = performance.now();
  const omitBody = printRoute(request.url ?? "");
  const result: Result = { omitBody };
  pending.set(request, result);
  pending.set(reply, result);
  const settle = (aborted: boolean) => {
    if (!pending.delete(request)) return;
    pending.delete(reply);
    aborted ||= result.stream === "interrupted";
    const durationMs = performance.now() - start;
    const statusCode = reply.statusCode;
    const failed =
      result.stream === "failed" || aborted || statusCode >= 400 || result.error !== undefined;
    if (
      !failed &&
      (policy.LOG_EXCLUDE_METHODS.includes(request.method ?? "") ||
        excluded(request.url ?? "", policy))
    )
      return;
    const route = request.route?.path ?? "[unmatched]";
    const auth = (request as NodeRequest & { sessionContext?: SessionAuthContext }).sessionContext;
    const exceptional =
      result.stream === "failed" || statusCode >= 500 || result.error !== undefined;
    const event = sanitizeEvent(
      {
        ...span,
        userId: auth?.userId,
        organizationId: auth?.organizationId,
        space: auth?.accessScope,
        startedAt,
        durationMs,
        statusCode,
        method: request.method ?? "UNKNOWN",
        route,
        exceptional,
        slow: !route.endsWith("/ai-chat/messages/send") && durationMs > policy.LOG_SLOW_REQUEST_MS,
        outcome: aborted ? "aborted" : failed ? "failed" : "completed",
        ...(omitBody || printRoute(route)
          ? {}
          : { request: { query: request.query, body: request.body }, response: result.response }),
        error: result.error,
      },
      policy,
    );
    if (exceptional) logger.error(event);
    else if (aborted || event.slow) logger.warn(event);
    else logger.log(event);
  };
  reply.once("finish", () => settle(false));
  reply.once("close", () => settle(!reply.writableFinished));
}
