import { Injectable, NotFoundException } from "@nestjs/common";
import { basicLayout } from "@xpense/shared";
import { and, eq, isNull, or } from "drizzle-orm";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import {
  printHidden,
  printVersions,
  rentalProperties,
  printTemplates as templates,
  users,
} from "../../db/schema.js";
import { buildOrganizationWriteLockQuery } from "../rental/organization-write-lock.repository.js";
import { available } from "./print-policy.js";

@Injectable()
export class PrintRepository {
  async lock(tx: Tx, org: string) {
    const [row] = await buildOrganizationWriteLockQuery(tx, org);
    if (!row) throw new NotFoundException("组织不存在");
  }
  async property(tx: Tx, org: string, id: string) {
    const [row] = await tx
      .select({ name: rentalProperties.name, address: rentalProperties.addressLine })
      .from(rentalProperties)
      .where(
        and(
          eq(rentalProperties.organizationId, org),
          eq(rentalProperties.id, id),
          isNull(rentalProperties.deletedAt),
        ),
      )
      .limit(1);
    if (!row) throw new NotFoundException("房产不存在");
    return row;
  }
  async actor(tx: Tx, id: string) {
    const [row] = await tx
      .select({ name: users.username })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!row) throw new NotFoundException("账号不存在");
    return row.name;
  }
  async initialize(tx: Tx, organizationId: string) {
    const [base] = await tx
      .insert(templates)
      .values({
        organizationId,
        creator: "系统",
        updatedBy: "系统",
        builtIn: true,
        name: "租赁收款单 · 241 × 140 mm",
        draft: basicLayout,
        published: 1,
      })
      .onConflictDoNothing()
      .returning({ id: templates.id });
    if (base)
      await tx.insert(printVersions).values({
        organizationId,
        templateId: base.id,
        version: 1,
        layout: basicLayout,
        author: "系统",
      });
  }
  async list(tx: Tx, org: string, property: string | null) {
    const rows = await tx
      .select({ row: templates, live: printVersions.layout })
      .from(templates)
      .leftJoin(
        printVersions,
        and(
          eq(printVersions.organizationId, templates.organizationId),
          eq(printVersions.templateId, templates.id),
          eq(printVersions.version, templates.published),
        ),
      )
      .where(
        and(
          eq(templates.organizationId, org),
          property
            ? or(isNull(templates.propertyId), eq(templates.propertyId, property))
            : isNull(templates.propertyId),
        ),
      )
      .orderBy(templates.name, templates.id);
    const hidden = property
      ? await tx
          .select({ id: printHidden.templateId })
          .from(printHidden)
          .where(and(eq(printHidden.organizationId, org), eq(printHidden.propertyId, property)))
      : [];
    return rows.flatMap(({ row, live }) => {
      const inherited = property !== null && row.propertyId === null;
      if (inherited && !live) return [];
      return [
        {
          ...row,
          draft: inherited && live ? live : row.draft,
          hidden: hidden.some((h) => h.id === row.id),
        },
      ];
    });
  }
  async choices(tx: Tx, org: string, property: string) {
    const rows = await this.list(tx, org, property);
    return available(
      rows,
      org,
      property,
      rows.filter((r) => r.hidden).map((r) => r.id),
    );
  }
  async version(tx: Tx, org: string, id: string, version: number) {
    const [row] = await tx
      .select()
      .from(printVersions)
      .where(
        and(
          eq(printVersions.organizationId, org),
          eq(printVersions.templateId, id),
          eq(printVersions.version, version),
        ),
      )
      .limit(1);
    if (!row) throw new NotFoundException("模板版本不存在");
    return row.layout;
  }
}
