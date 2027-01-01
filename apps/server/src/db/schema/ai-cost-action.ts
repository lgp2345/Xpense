import { bigint, integer, jsonb, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

const fields = () => ({
  id: uuid().primaryKey().defaultRandom(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
export const aiCostActions = snakeCase.table("ai_cost_actions", {
  ...fields(),
  callId: uuid().notNull(),
  actorId: uuid().notNull(),
  requestId: text().notNull(),
  reason: text().notNull(),
  action: text().notNull(),
  tokens: bigint({ mode: "bigint" }),
  result: jsonb().notNull(),
});
export const aiRetentionSettings = snakeCase.table("ai_retention_settings", {
  id: integer().primaryKey(),
  months: integer().notNull().default(12),
  version: integer().notNull(),
});
export const aiPurgeBatches = snakeCase.table("ai_purge_batches", {
  ...fields(),
  months: integer().notNull(),
  removed: integer().notNull(),
  cutoff: timestamp({ withTimezone: true }).notNull(),
});
