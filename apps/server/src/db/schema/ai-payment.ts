import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  snakeCase,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { aiPeriods, aiSubscriptions } from "./ai-subscription.js";
import { users } from "./identity.js";

const fields = {
  id: uuid().primaryKey().defaultRandom(),
  organizationId: uuid().notNull(),
  subscriptionId: uuid().notNull(),
  version: integer().notNull(),
  amountFen: bigint({ mode: "bigint" }).notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
};

/** 资金事件只追加。更正引用最初的收退款记录，保留每次登记时间与业务日期。 */
export const aiPaymentEvents = snakeCase.table(
  "ai_payment_events",
  {
    ...fields,
    actorId: uuid()
      .notNull()
      .references(() => users.id),
    originalEventId: uuid(),
    kind: text().$type<"receipt" | "refund" | "correct-receipt" | "correct-refund">().notNull(),
    businessDate: date({ mode: "string" }).notNull(),
    serviceEnd: date({ mode: "string" }),
    reason: text().notNull(),
  },
  (t) => [
    unique("ai_payment_scope").on(t.organizationId, t.subscriptionId, t.id),
    unique("ai_payment_version").on(t.subscriptionId, t.version),
    uniqueIndex("ai_payment_receipt").on(t.subscriptionId).where(sql`${t.kind}='receipt'`),
    foreignKey({
      name: "ai_payment_contract_fk",
      columns: [t.organizationId, t.subscriptionId],
      foreignColumns: [aiSubscriptions.organizationId, aiSubscriptions.id],
    }),
    foreignKey({
      name: "ai_payment_source_fk",
      columns: [t.organizationId, t.subscriptionId, t.originalEventId],
      foreignColumns: [t.organizationId, t.subscriptionId, t.id],
    }),
    check(
      "ai_payment_amount",
      sql`${t.amountFen}>=0 AND ${t.version}>0 AND (${t.kind}<>'refund' OR ${t.amountFen}>0)`,
    ),
    check(
      "ai_payment_kind",
      sql`((${t.kind} IN ('receipt','refund') AND ${t.originalEventId} IS NULL) OR (${t.kind} IN ('correct-receipt','correct-refund') AND ${t.originalEventId} IS NOT NULL)) AND (${t.kind} IN ('receipt','correct-receipt'))=(${t.serviceEnd} IS NULL) AND (${t.kind}='receipt' OR length(trim(${t.reason}))>0)`,
    ),
    index("ai_payment_calendar").on(t.businessDate, t.organizationId),
  ],
);

/** 当前投影版本由订阅单指定，历史版本可追溯。负调整可能发生在服务期外。 */
export const aiRevenueDays = snakeCase.table(
  "ai_revenue_days",
  {
    ...fields,
    sourceEventId: uuid().notNull(),
    periodId: uuid(),
    localDate: date({ mode: "string" }).notNull(),
    beijingDate: date({ mode: "string" }).notNull(),
  },
  (t) => [
    foreignKey({
      name: "ai_revenue_source_fk",
      columns: [t.organizationId, t.subscriptionId, t.sourceEventId],
      foreignColumns: [
        aiPaymentEvents.organizationId,
        aiPaymentEvents.subscriptionId,
        aiPaymentEvents.id,
      ],
    }),
    foreignKey({
      name: "ai_revenue_period_fk",
      columns: [t.organizationId, t.subscriptionId, t.periodId],
      foreignColumns: [aiPeriods.organizationId, aiPeriods.subscriptionId, aiPeriods.id],
    }),
    unique("ai_revenue_once")
      .on(t.subscriptionId, t.version, t.periodId, t.localDate)
      .nullsNotDistinct(),
    index("ai_revenue_calendar").on(t.beijingDate, t.organizationId),
  ],
);
