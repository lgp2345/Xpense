import type { ChatMessage, ChatMessageStatus, ChatSpace, PermissionKey } from "@xpense/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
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
import { organizations, users } from "./identity.js";

export const chatConversations = snakeCase.table(
  "chat_conversations",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    space: text().$type<ChatSpace>().notNull(),
    organizationId: uuid().references(() => organizations.id),
    boundOrganizationId: uuid().references(() => organizations.id),
    title: text().notNull().default("新会话"),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    check(
      "chat_space_check",
      sql`(${t.space} = 'organization' AND ${t.organizationId} IS NOT NULL) OR (${t.space} IN ('personal','platform') AND ${t.organizationId} IS NULL)`,
    ),
    check("chat_binding_check", sql`${t.boundOrganizationId} IS NULL OR ${t.space} = 'personal'`),
    index("chat_space_list_idx").on(t.userId, t.space, t.organizationId, t.updatedAt, t.id),
  ],
);
export const chatMessages = snakeCase.table(
  "chat_messages",
  {
    id: uuid().primaryKey().defaultRandom(),
    conversationId: uuid()
      .notNull()
      .references(() => chatConversations.id),
    sequence: integer().notNull(),
    clientRequestId: uuid().notNull(),
    role: text().$type<ChatMessage["role"]>().notNull(),
    status: text().$type<ChatMessageStatus>().notNull(),
    originQuestionId: uuid(),
    traceId: uuid(),
    sourceMessageId: uuid(),
    readQueries: jsonb().$type<{ name: string; input: Record<string, unknown> }[]>(),
    terminationReason: text().$type<"user_stop" | "disconnect" | "timeout">(),
    content: text().notNull().default(""),
    requiredPermissions: text().array().$type<PermissionKey>().notNull().default(sql`'{}'::text[]`),
    containsContact: boolean().notNull().default(false),
    selection: jsonb().$type<unknown>().default(sql`null`),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("chat_message_order_idx").on(t.conversationId, t.sequence),
    uniqueIndex("chat_request_idx").on(t.conversationId, t.clientRequestId, t.role),
    uniqueIndex("chat_active_idx").on(t.conversationId).where(sql`${t.status} = 'generating'`),
    check(
      "chat_message_status_check",
      sql`(${t.role}='user' AND ${t.status}='completed') OR (${t.role}='assistant' AND ${t.status} IN ('generating','completed','failed','interrupted'))`,
    ),
  ],
);

/** 每次工具查询独立保存，展示投影最多 500 行，数组顺序即原查询顺序。 */
export const chatSnapshots = snakeCase.table(
  "chat_snapshots",
  {
    id: uuid().primaryKey().defaultRandom(),
    messageId: uuid()
      .notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    source: text().notNull(),
    filters: jsonb().$type<Record<string, unknown>>().notNull(),
    columns: text().array().notNull(),
    rows: jsonb()
      .$type<{ ref: { kind: string; id: string; propertyId?: string }; cells: string[] }[]>()
      .notNull(),
    total: integer().notNull(),
    totals: jsonb().$type<Record<string, string>>().notNull(),
    truncated: boolean().notNull(),
    queriedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("chat_snapshot_message_idx").on(t.messageId, t.queriedAt),
    check(
      "chat_snapshot_limit",
      sql`jsonb_array_length(${t.rows}) <= 500 AND jsonb_array_length(${t.rows}) <= ${t.total}`,
    ),
  ],
);
