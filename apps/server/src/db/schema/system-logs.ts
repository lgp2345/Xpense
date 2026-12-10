import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  snakeCase,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { SafeEvent } from "../../common/logging/log-event.js";

export const systemLogs = snakeCase.table(
  "system_logs",
  {
    id: uuid().primaryKey(),
    requestId: text(),
    traceId: uuid().notNull(),
    spanId: uuid().notNull().unique(),
    parentSpanId: uuid(),
    category: text().notNull(),
    level: text().notNull(),
    status: text().notNull(),
    isError: boolean().notNull(),
    isSlow: boolean().notNull(),
    userId: uuid(),
    organizationId: uuid(),
    space: text(),
    method: text(),
    route: text(),
    httpStatus: integer(),
    service: text(),
    model: text(),
    firstTokenMs: doublePrecision(),
    inputTokens: integer(),
    outputTokens: integer(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    endedAt: timestamp({ withTimezone: true }).notNull(),
    durationMs: doublePrecision().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [
    index("system_logs_time_idx").on(t.startedAt, t.id),
    index("system_logs_trace_idx").on(t.traceId, t.startedAt),
    index("system_logs_request_idx").on(t.requestId, t.startedAt),
    index("system_logs_category_idx").on(t.category, t.startedAt),
    index("system_logs_error_idx").on(t.isError, t.startedAt),
    index("system_logs_org_idx").on(t.organizationId, t.startedAt),
    index("system_logs_user_idx").on(t.userId, t.startedAt),
    index("system_logs_expiry_idx").on(t.expiresAt),
  ],
);
export const systemLogDetails = snakeCase.table("system_log_details", {
  logId: uuid()
    .primaryKey()
    .references(() => systemLogs.id, { onDelete: "cascade" }),
  payload: jsonb()
    .$type<Pick<SafeEvent, "request" | "response" | "diagnostic" | "finishReason">>()
    .notNull(),
});
