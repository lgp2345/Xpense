export type LogCategory = "request" | "http" | "ai" | "sql" | "error";
export type LogQuery = {
  category?: LogCategory;
  page: number;
  pageSize: number;
  from?: string;
  to?: string;
  userId?: string;
  userKeyword?: string;
  organizationKeyword?: string;
  organizationId?: string;
  route?: string;
  service?: string;
  httpStatus?: number;
  slow?: boolean;
  traceId?: string;
  requestId?: string;
};
export type LogSummary = {
  id: string;
  traceId: string;
  requestId: string | null;
  spanId: string;
  parentSpanId: string | null;
  category: string;
  level: string;
  status: string;
  isError: boolean;
  isSlow: boolean;
  userId: string | null;
  organizationId: string | null;
  organizationName?: string | null;
  space: string | null;
  method: string | null;
  route: string | null;
  httpStatus: number | null;
  service: string | null;
  model: string | null;
  firstTokenMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  expiresAt: string;
};
export type LogDetail = LogSummary & { payload: Record<string, unknown> | null };
export type LogTrace = { items: LogSummary[]; truncated: boolean };
export type OperationQuery = Pick<
  LogQuery,
  | "page"
  | "pageSize"
  | "from"
  | "to"
  | "traceId"
  | "organizationId"
  | "userKeyword"
  | "organizationKeyword"
> & {
  actorUserId?: string;
  targetType?: string;
  targetId?: string;
  action?: string;
  result?: "succeeded" | "failed";
};
export type OperationSummary = {
  id: string;
  traceId: string | null;
  requestId: string | null;
  actorUserId: string | null;
  organizationId: string | null;
  organizationName?: string | null;
  space: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  result: "succeeded" | "failed";
  createdAt: string;
  expiresAt: string;
};
export type OperationDetail = OperationSummary & {
  changes: { before?: Record<string, unknown>; after?: Record<string, unknown> };
};
