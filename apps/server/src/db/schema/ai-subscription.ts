import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  snakeCase,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations, users } from "./identity.js";

const scope = {
  id: uuid().primaryKey().defaultRandom(),
  organizationId: uuid()
    .notNull()
    .references(() => organizations.id),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
};
const window = {
  timezone: text().notNull(),
  anchorDay: integer().notNull(),
  localStart: date({ mode: "string" }).notNull(),
  localEnd: date({ mode: "string" }).notNull(),
  startAt: timestamp({ withTimezone: true }).notNull(),
  endAt: timestamp({ withTimezone: true }).notNull(),
  monthTokens: bigint({ mode: "bigint" }).notNull(),
};

/** 每笔购买固定一份约定，退款只更新实际截止和收款版本。 */
export const aiSubscriptions = snakeCase.table(
  "ai_subscriptions",
  {
    ...scope,
    ...window,
    previousId: uuid(),
    months: integer().notNull(),
    rentFen: bigint({ mode: "bigint" }).notNull(),
    dueFen: bigint({ mode: "bigint" }).notNull(),
    effectiveEnd: timestamp({ withTimezone: true }).notNull(),
    paymentVersion: integer().notNull().default(1),
    actorId: uuid()
      .notNull()
      .references(() => users.id),
  },
  (t) => [
    unique("ai_subscription_scope").on(t.organizationId, t.id),
    foreignKey({
      name: "ai_subscription_previous_fk",
      columns: [t.organizationId, t.previousId],
      foreignColumns: [t.organizationId, t.id],
    }),
    check(
      "ai_subscription_terms",
      sql`${t.anchorDay} BETWEEN 1 AND 31 AND ${t.months}>0 AND ${t.monthTokens}>=0 AND ${t.rentFen}>=0 AND ${t.dueFen}=${t.rentFen}*${t.months} AND ${t.paymentVersion}>0`,
    ),
    check(
      "ai_subscription_dates",
      sql`${t.localStart}<${t.localEnd} AND ${t.startAt}<${t.endAt} AND ${t.effectiveEnd} BETWEEN ${t.startAt} AND ${t.endAt}`,
    ),
    index("ai_subscription_timeline").on(t.organizationId, t.startAt, t.effectiveEnd),
  ],
);

export const aiPeriods = snakeCase.table(
  "ai_periods",
  {
    ...scope,
    ...window,
    subscriptionId: uuid().notNull(),
    ordinal: integer().notNull(),
    baseTokens: bigint({ mode: "bigint" }).notNull(),
  },
  (t) => [
    unique("ai_period_scope").on(t.organizationId, t.id),
    unique("ai_period_contract_scope").on(t.organizationId, t.subscriptionId, t.id),
    unique("ai_period_ordinal").on(t.subscriptionId, t.ordinal),
    foreignKey({
      name: "ai_period_subscription_fk",
      columns: [t.organizationId, t.subscriptionId],
      foreignColumns: [aiSubscriptions.organizationId, aiSubscriptions.id],
    }),
    check(
      "ai_period_terms",
      sql`${t.ordinal}>0 AND ${t.anchorDay} BETWEEN 1 AND 31 AND ${t.monthTokens}>=0 AND ${t.baseTokens}>=0`,
    ),
    check("ai_period_dates", sql`${t.startAt}<${t.endAt} AND ${t.localStart}<${t.localEnd}`),
    index("ai_period_timeline").on(t.organizationId, t.startAt, t.endAt),
  ],
);

/** 组织级版本按事件追加。暂停、恢复与调额不修改原订阅约定。 */
export const aiServiceEvents = snakeCase.table(
  "ai_service_events",
  {
    ...scope,
    subscriptionId: uuid().notNull(),
    actorId: uuid()
      .notNull()
      .references(() => users.id),
    action: text().notNull(),
    version: integer().notNull(),
    reason: text().notNull().default(""),
    details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    unique("ai_service_version").on(t.organizationId, t.version),
    foreignKey({
      name: "ai_service_contract_fk",
      columns: [t.organizationId, t.subscriptionId],
      foreignColumns: [aiSubscriptions.organizationId, aiSubscriptions.id],
    }),
    check(
      "ai_service_action",
      sql`${t.version}>0 AND (${t.action}<>'pause' OR length(trim(${t.reason}))>0)`,
    ),
  ],
);

export const aiCommands = snakeCase.table(
  "ai_commands",
  {
    ...scope,
    organizationId: uuid().references(() => organizations.id),
    actorId: uuid()
      .notNull()
      .references(() => users.id),
    action: text().notNull(),
    requestId: text().notNull(),
    payload: jsonb().notNull(),
    result: jsonb(),
  },
  (t) => [
    unique("ai_command_once")
      .on(t.actorId, t.organizationId, t.action, t.requestId)
      .nullsNotDistinct(),
  ],
);
