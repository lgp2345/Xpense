import type { PersonalCategoryKey, PersonalEntryKind } from "@xpense/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  snakeCase,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./identity.js";

export const personalEntries = snakeCase.table(
  "personal_entries",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    kind: text().$type<PersonalEntryKind>().notNull(),
    originalEntryId: uuid(),
    amountMinor: bigint({ mode: "number" }).notNull(),
    currencyCode: text().$type<"CNY">().notNull().default("CNY"),
    categoryKey: text().$type<PersonalCategoryKey>().notNull(),
    occurredOn: date({ mode: "string" }).notNull(),
    note: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: "personal_entries_original_fk",
      columns: [t.originalEntryId],
      foreignColumns: [t.id],
    }),
    check("personal_entries_amount_check", sql`${t.amountMinor} BETWEEN 1 AND 9007199254740991`),
    check("personal_entries_currency_check", sql`${t.currencyCode} = 'CNY'`),
    check(
      "personal_entries_date_check",
      sql`${t.occurredOn} BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'`,
    ),
    check("personal_entries_note_check", sql`${t.note} IS NULL OR char_length(${t.note}) <= 500`),
    check(
      "personal_entries_kind_category_check",
      sql`(${t.kind} = 'income' AND ${t.categoryKey} IN ('salary','bonus','other-income')) OR (${t.kind} IN ('expense','refund') AND ${t.categoryKey} IN ('food','transport','shopping','housing','health','education','entertainment','other-expense'))`,
    ),
    check(
      "personal_entries_refund_check",
      sql`(${t.kind} = 'refund' AND ${t.originalEntryId} IS NOT NULL AND ${t.originalEntryId} <> ${t.id}) OR (${t.kind} IN ('income','expense') AND ${t.originalEntryId} IS NULL)`,
    ),
    index("personal_entries_date_idx")
      .on(t.userId, t.occurredOn, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    index("personal_entries_filter_idx")
      .on(t.userId, t.kind, t.categoryKey, t.occurredOn)
      .where(sql`${t.deletedAt} IS NULL`),
    index("personal_entries_refund_idx")
      .on(t.userId, t.originalEntryId)
      .where(sql`${t.deletedAt} IS NULL AND ${t.kind} = 'refund'`),
  ],
);
