import type { PrintDraft } from "@xpense/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { organizations, users } from "./identity.js";

export const printTemplates = snakeCase.table(
  "print_templates",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid(),
    name: varchar().notNull(),
    sceneCode: varchar().$type<PrintDraft["sceneCode"]>().notNull(),
    template: jsonb().$type<PrintDraft["template"]>().notNull(),
    fieldBindings: jsonb().$type<PrintDraft["fieldBindings"]>().notNull(),
    paginationSettings: jsonb().$type<PrintDraft["paginationSettings"]>().notNull(),
    isDefault: boolean().notNull().default(false),
    enabled: boolean().notNull().default(false),
    sortOrder: integer().notNull().default(0),
    version: integer().notNull().default(1),
    remark: text(),
    createdByUserId: uuid()
      .notNull()
      .references(() => users.id),
    updatedByUserId: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: "print_templates_organization_fk",
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete("restrict"),
    check(
      "print_templates_default_active",
      sql`not ${t.isDefault} or (${t.enabled} and ${t.deletedAt} is null)`,
    ),
    uniqueIndex("print_templates_system_default_idx")
      .on(t.sceneCode)
      .where(sql`${t.isDefault} and ${t.organizationId} is null`),
    uniqueIndex("print_templates_org_default_idx")
      .on(t.organizationId, t.sceneCode)
      .where(sql`${t.isDefault} and ${t.organizationId} is not null`),
    index("print_templates_available_idx")
      .on(t.organizationId, t.sceneCode, t.enabled, t.sortOrder, t.id)
      .where(sql`${t.deletedAt} is null`),
  ],
);
export type PrintTemplateRow = typeof printTemplates.$inferSelect;
