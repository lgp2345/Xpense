import { index, jsonb, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

export type OperationChanges = Partial<Record<"before" | "after", Record<string, unknown>>>;
export const operationLogs = snakeCase.table(
  "operation_logs",
  {
    id: uuid().primaryKey(),
    traceId: uuid(),
    requestId: text(),
    actorUserId: uuid(),
    organizationId: uuid(),
    space: text().$type<"platform" | "organization">(),
    action: text().notNull(),
    targetType: text().notNull(),
    targetId: text(),
    result: text().$type<"succeeded" | "failed">().notNull(),
    changes: jsonb().$type<OperationChanges>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [
    index("operation_logs_time_idx").on(t.createdAt, t.id),
    index("operation_logs_target_idx").on(t.targetType, t.targetId, t.createdAt),
    index("operation_logs_actor_idx").on(t.actorUserId, t.createdAt),
    index("operation_logs_trace_idx").on(t.traceId),
    index("operation_logs_expiry_idx").on(t.expiresAt),
  ],
);
