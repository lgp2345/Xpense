import type { PrintDocument, PrintLayout } from "@xpense/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  foreignKey,
  integer,
  jsonb,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations } from "./identity.js";
import { rentalProperties } from "./rental.js";
import { rentalCashEntries } from "./rental-cash.js";

const org = () =>
  uuid()
    .notNull()
    .references(() => organizations.id);
export const printTemplates = snakeCase.table(
  "print_templates",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: org(),
    propertyId: uuid(),
    name: text().notNull(),
    creator: text().notNull(),
    builtIn: boolean().notNull().default(false),
    enabled: boolean().notNull().default(false),
    isDefault: boolean().notNull().default(false),
    published: integer().notNull().default(0),
    revision: integer().notNull().default(1),
    draft: jsonb().$type<PrintLayout>().notNull(),
    updatedBy: text().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("print_template_scope").on(t.organizationId, t.id),
    foreignKey({
      columns: [t.organizationId, t.propertyId],
      foreignColumns: [rentalProperties.organizationId, rentalProperties.id],
    }),
    uniqueIndex("print_base_once").on(t.organizationId).where(sql`${t.builtIn}`),
    uniqueIndex("print_org_default")
      .on(t.organizationId)
      .where(sql`${t.isDefault} and ${t.propertyId} is null`),
    uniqueIndex("print_property_default")
      .on(t.organizationId, t.propertyId)
      .where(sql`${t.isDefault} and ${t.propertyId} is not null`),
  ],
);
export const printVersions = snakeCase.table(
  "print_versions",
  {
    organizationId: org(),
    templateId: uuid().notNull(),
    version: integer().notNull(),
    layout: jsonb().$type<PrintLayout>().notNull(),
    author: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.templateId, t.version] }),
    foreignKey({
      columns: [t.organizationId, t.templateId],
      foreignColumns: [printTemplates.organizationId, printTemplates.id],
    }),
  ],
);
export const printHidden = snakeCase.table(
  "print_hidden",
  {
    organizationId: org(),
    templateId: uuid().notNull(),
    propertyId: uuid().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.templateId, t.propertyId] }),
    foreignKey({
      columns: [t.organizationId, t.templateId],
      foreignColumns: [printTemplates.organizationId, printTemplates.id],
    }),
    foreignKey({
      columns: [t.organizationId, t.propertyId],
      foreignColumns: [rentalProperties.organizationId, rentalProperties.id],
    }),
  ],
);
export const printReceipts = snakeCase.table(
  "print_receipts",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: org(),
    contractId: uuid().notNull(),
    receiptId: uuid().notNull().unique(),
    document: jsonb().$type<PrintDocument>().notNull(),
    operatorId: uuid().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.contractId, t.receiptId],
      foreignColumns: [
        rentalCashEntries.organizationId,
        rentalCashEntries.contractId,
        rentalCashEntries.id,
      ],
    }),
  ],
);
