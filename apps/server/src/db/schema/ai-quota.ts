import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  snakeCase,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { aiPeriods } from "./ai-subscription.js";
import { organizations, users } from "./identity.js";

const fields = {
  id: uuid().primaryKey().defaultRandom(),
  organizationId: uuid()
    .notNull()
    .references(() => organizations.id),
  periodId: uuid(),
  actorId: uuid()
    .notNull()
    .references(() => users.id),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
};

/** 平台与组织的设置相互独立。清除设置保留版本，避免旧预览再次生效。 */
export const aiQuotaRules = snakeCase.table(
  "ai_quota_rules",
  {
    ...fields,
    userId: uuid()
      .notNull()
      .references(() => users.id),
    layer: text().$type<"platform" | "organization">().notNull(),
    limit: bigint({ mode: "bigint" }),
    version: integer().notNull(),
  },
  (t) => [
    foreignKey({
      name: "ai_quota_period_fk",
      columns: [t.organizationId, t.periodId],
      foreignColumns: [aiPeriods.organizationId, aiPeriods.id],
    }),
    check(
      "ai_quota_rule_scope",
      sql`(${t.layer}='organization' OR (${t.layer}='platform' AND ${t.periodId} IS NULL)) AND ${t.version}>0 AND ${t.limit}>=0`,
    ),
    uniqueIndex("ai_quota_permanent")
      .on(t.organizationId, t.userId, t.layer)
      .where(sql`${t.periodId} IS NULL`),
    uniqueIndex("ai_quota_temporary")
      .on(t.organizationId, t.userId, t.layer, t.periodId)
      .where(sql`${t.periodId} IS NOT NULL`),
  ],
);

/** 预览即绑定目标、选项、版本。确认另存各行实际结果。 */
export const aiQuotaBatches = snakeCase.table(
  "ai_quota_batches",
  {
    ...fields,
    periodId: uuid().notNull(),
    selection: jsonb().notNull(),
    preview: jsonb().notNull(),
    outcome: jsonb(),
    confirmedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    unique("ai_quota_batch_scope").on(t.organizationId, t.id),
    foreignKey({
      name: "ai_quota_batch_period_fk",
      columns: [t.organizationId, t.periodId],
      foreignColumns: [aiPeriods.organizationId, aiPeriods.id],
    }),
  ],
);

export const aiQuotaChanges = snakeCase.table(
  "ai_quota_changes",
  {
    ...fields,
    userId: uuid()
      .notNull()
      .references(() => users.id),
    batchId: uuid(),
    version: integer().notNull(),
    layer: text().notNull(),
    duration: text().notNull(),
    remark: text().notNull(),
    before: jsonb().notNull(),
    after: jsonb().notNull(),
  },
  (t) => [
    foreignKey({
      name: "ai_change_batch_fk",
      columns: [t.organizationId, t.batchId],
      foreignColumns: [aiQuotaBatches.organizationId, aiQuotaBatches.id],
    }),
    foreignKey({
      name: "ai_change_period_fk",
      columns: [t.organizationId, t.periodId],
      foreignColumns: [aiPeriods.organizationId, aiPeriods.id],
    }),
    index("ai_quota_change_history").on(t.organizationId, t.userId, t.createdAt),
  ],
);
