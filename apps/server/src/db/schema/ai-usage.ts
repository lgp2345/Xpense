import type { AiCostStatus, ChatSpace } from "@xpense/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  snakeCase,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { Rates } from "../../modules/ai-billing/price.rules.js";
import { aiPrices } from "./ai-price.js";
import { aiPeriods } from "./ai-subscription.js";
export const aiUsageRuns = snakeCase.table(
  "ai_usage_runs",
  {
    id: uuid().primaryKey(),
    organizationId: uuid(),
    periodId: uuid(),
    userId: uuid().notNull(),
    conversationId: uuid().notNull(),
    scope: text().$type<ChatSpace>().notNull(),
    localDate: text().notNull(),
    acceptedAt: timestamp({ withTimezone: true }).notNull(),
    counted: boolean().notNull().default(false),
  },
  (t) => [
    check("ai_payer", sql`(organization_id is null)=(period_id is null)`),
    foreignKey({
      columns: [t.organizationId, t.periodId],
      foreignColumns: [aiPeriods.organizationId, aiPeriods.id],
    }),
    index("ai_run_owner").on(t.organizationId, t.userId, t.periodId),
  ],
);
export const aiModelCalls = snakeCase.table(
  "ai_model_calls",
  {
    id: uuid().primaryKey().defaultRandom(),
    replyId: uuid()
      .notNull()
      .references(() => aiUsageRuns.id),
    round: integer().notNull(),
    attempt: integer().notNull().default(1),
    provider: text().notNull(),
    model: text().notNull(),
    calledAt: timestamp({ withTimezone: true }).notNull(),
    endedAt: timestamp({ withTimezone: true }),
    outcome: text().notNull().default("running"),
    input: bigint({ mode: "bigint" }),
    output: bigint({ mode: "bigint" }),
    cacheHit: bigint({ mode: "bigint" }),
    tokens: bigint({ mode: "bigint" }),
    priceVersionId: uuid().references(() => aiPrices.id),
    rates: jsonb().$type<Rates>(),
    cost: numeric({ precision: 38, scale: 8 }),
    status: text().$type<AiCostStatus>().notNull().default("pending"),
    reason: text(),
    version: integer().notNull().default(0),
    summaryVersion: integer().notNull().default(-1),
  },
  (t) => [
    unique("ai_call_key").on(t.replyId, t.round, t.attempt),
    index("ai_call_state").on(t.status, t.calledAt),
    check(
      "ai_cost_state",
      sql`((status in ('pending','unavailable') and cost is null) or (status in ('calculated','estimated') and cost is not null and cost>=0)) and tokens>=0 and input>=0 and output>=0 and cache_hit>=0`,
    ),
  ],
);
export const aiCallKeys = snakeCase.table(
  "ai_call_keys",
  { replyId: uuid().notNull(), round: integer().notNull(), attempt: integer().notNull() },
  (t) => [unique().on(t.replyId, t.round, t.attempt)],
);
