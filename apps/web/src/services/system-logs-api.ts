import type {
  LogDetail,
  LogQuery,
  LogSummary,
  LogTrace,
  OperationDetail,
  OperationQuery,
  OperationSummary,
  PageResult,
} from "@xpense/shared";
import type { ApiClient } from "./api-client";
export function createSystemLogsApi(client: ApiClient) {
  function get<T>(path: string, params: object, signal: AbortSignal) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params))
      if (value !== undefined && value !== "") query.set(key, String(value));
    return client.get<T>(`/platform/logs/${path}?${query}`, { signal, errorFeedback: "ignore" });
  }
  return {
    operations: (query: OperationQuery, signal: AbortSignal) =>
      get<PageResult<OperationSummary>>("operations/list", query, signal),
    operation: (id: string, signal: AbortSignal) =>
      get<OperationDetail>("operations/detail", { id }, signal),
    list: (query: LogQuery, signal: AbortSignal) =>
      get<PageResult<LogSummary>>("list", query, signal),
    detail: (id: string, signal: AbortSignal) => get<LogDetail>("detail", { id }, signal),
    trace: (traceId: string, signal: AbortSignal) => get<LogTrace>("trace", { traceId }, signal),
  };
}
export type SystemLogsApi = ReturnType<typeof createSystemLogsApi>;
