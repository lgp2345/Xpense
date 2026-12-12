import type { ChatParameterOrigin, ChatTaskAction, ChatTaskStatus } from "@xpense/shared";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { chatConversations } from "./ai-chat.js";
import { organizations, users } from "./identity.js";
export const chatTasks = snakeCase.table(
  "chat_tasks",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: uuid()
      .notNull()
      .references(() => users.id),
    organizationId: uuid().references(() => organizations.id),
    conversationId: uuid().references(() => chatConversations.id, { onDelete: "set null" }),
    action: text().$type<ChatTaskAction>().notNull(),
    status: text().$type<ChatTaskStatus>().notNull(),
    revision: integer().notNull().default(1),
    values: jsonb().$type<Record<string, unknown>>().notNull(),
    origins: jsonb().$type<Record<string, ChatParameterOrigin>>().notNull(),
    previousValues: jsonb().$type<Record<string, unknown>>(),
    lastEditedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index("chat_tasks_owner_idx").on(t.ownerId, t.organizationId, t.status, t.lastEditedAt),
    check("chat_task_revision", sql`${t.revision} > 0`),
    check(
      "chat_task_contract_scope",
      sql`${t.action} <> 'contract.create' OR ${t.organizationId} IS NOT NULL`,
    ),
  ],
);

/** 按确认组与版本保留最小执行凭证，不保存聊天原文。 */
export const chatExecutions = snakeCase.table(
  "chat_executions",
  {
    id: uuid().primaryKey().defaultRandom(),
    taskId: uuid().notNull(),
    revision: integer().notNull(),
    ownerId: uuid()
      .notNull()
      .references(() => users.id),
    organizationId: uuid().references(() => organizations.id),
    action: text().$type<ChatTaskAction>().notNull(),
    requestId: uuid().notNull(),
    resultId: uuid().notNull(),
    confirmedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("chat_execution_once").on(t.taskId, t.revision)],
);
