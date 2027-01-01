import type { AiCostStatus, ChatSpace } from "@xpense/shared";
import {
  bigint,
  boolean,
  integer,
  numeric,
  snakeCase,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const owner = () => ({
  organizationId: uuid(),
  userId: uuid().notNull(),
  periodId: uuid(),
  tokens: bigint({ mode: "bigint" }).notNull(),
  calls: integer().notNull(),
  messages: integer().notNull(),
});
export const aiUsageDays = snakeCase.table(
  "ai_usage_days",
  { ...owner(), localDate: text().notNull(), scope: text().$type<ChatSpace>().notNull() },
  (t) => [
    unique().on(t.organizationId, t.userId, t.periodId, t.localDate, t.scope).nullsNotDistinct(),
  ],
);
export const aiConversationUsage = snakeCase.table(
  "ai_conversation_usage",
  {
    ...owner(),
    conversationId: uuid().notNull(),
    scope: text().$type<ChatSpace>().notNull(),
    deleted: boolean().notNull().default(false),
    lastUsedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [unique().on(t.organizationId, t.userId, t.periodId, t.conversationId).nullsNotDistinct()],
);
export const aiModelCostDays = snakeCase.table(
  "ai_model_cost_days",
  {
    organizationId: uuid(),
    beijingDate: text().notNull(),
    provider: text().notNull(),
    model: text().notNull(),
    priceVersionId: uuid(),
    status: text().$type<AiCostStatus>().notNull(),
    calls: integer().notNull(),
    tokens: bigint({ mode: "bigint" }).notNull(),
    cost: numeric({ precision: 38, scale: 8 }),
  },
  (t) => [
    unique("ai_daily_cost")
      .on(t.organizationId, t.beijingDate, t.provider, t.model, t.priceVersionId, t.status)
      .nullsNotDistinct(),
  ],
);
