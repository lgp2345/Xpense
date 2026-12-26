import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import {
  type AvailablePage,
  type AvailableQuery,
  type AvailableTemplate,
  inspectDraft,
  type ListQuery,
  type SceneCode,
  type TemplateDetail,
  type TemplatePage,
  type TemplateSummary,
} from "@xpense/shared";
import { and, count, eq, isNull, or, sql } from "drizzle-orm";
import type { AppDb, AppDbExecutor } from "../../../db/db.module.js";
import { DB } from "../../../db/db.tokens.js";
import { type PrintTemplateRow, printTemplates as t, users } from "../../../db/schema.js";
import { rankTemplates } from "./default-selection.js";
import { permits, type Scope } from "./template-scope.js";

export function owned(org: string | null) {
  return org === null ? isNull(t.organizationId) : eq(t.organizationId, org);
}
function visible(org: string | null) {
  return and(
    isNull(t.deletedAt),
    org === null ? owned(null) : or(owned(org), and(owned(null), eq(t.enabled, true))),
  );
}
export async function currentDefault(db: AppDbExecutor, org: string | null, scene: SceneCode) {
  const [row] = await db
    .select({ id: t.id, version: t.version })
    .from(t)
    .where(and(owned(org), eq(t.sceneCode, scene), isNull(t.deletedAt), eq(t.isDefault, true)));
  return row ?? null;
}
function candidate(row: PrintTemplateRow): AvailableTemplate {
  const {
    id,
    name,
    version,
    organizationId,
    template: {
      basePdf: { width, height },
    },
  } = row;
  return {
    id,
    name,
    version,
    width,
    height,
    source: organizationId === null ? "system" : "organization",
  };
}
function summary(scope: Scope, row: PrintTemplateRow, updatedBy: string): TemplateSummary {
  const { sceneCode, enabled, isDefault, sortOrder, updatedAt } = row;
  const mine = row.organizationId === scope.organizationId;
  return {
    ...candidate(row),
    sceneCode,
    enabled,
    isDefault,
    sortOrder,
    updatedAt: updatedAt.toISOString(),
    updatedBy,
    capabilities: {
      canUpdate: mine && permits(scope, "print_templates:update"),
      canCopy: permits(scope, "print_templates:read") && permits(scope, "print_templates:create"),
      canDelete: mine && permits(scope, "print_templates:delete"),
    },
  };
}
@Injectable()
export class TemplateRepository {
  constructor(@Inject(DB) private readonly db: AppDb) {}
  async list(scope: Scope, q: ListQuery): Promise<TemplatePage> {
    const { page, pageSize, name, sceneCode, enabled } = q;
    const where = and(
      visible(scope.organizationId),
      sceneCode ? eq(t.sceneCode, sceneCode) : undefined,
      enabled === undefined ? undefined : eq(t.enabled, enabled),
      name ? sql`strpos(lower(${t.name}),lower(${name}))>0` : undefined,
    );
    const [rows, counts, selected] = await Promise.all([
      this.db
        .select({ row: t, updatedBy: users.username })
        .from(t)
        .innerJoin(users, eq(users.id, t.updatedByUserId))
        .where(where)
        .orderBy(t.sortOrder, t.id)
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db.select({ total: count() }).from(t).where(where),
      sceneCode ? currentDefault(this.db, scope.organizationId, sceneCode) : null,
    ]);
    return {
      items: rows.map(({ row, updatedBy }) => summary(scope, row, updatedBy)),
      total: counts[0]?.total ?? 0,
      page,
      pageSize,
      ...(sceneCode ? { currentDefault: selected } : {}),
    };
  }
  async detail(scope: Scope, id: string): Promise<TemplateDetail> {
    const [entry] = await this.db
      .select({ row: t, updatedBy: users.username })
      .from(t)
      .innerJoin(users, eq(users.id, t.updatedByUserId))
      .where(and(visible(scope.organizationId), eq(t.id, id)));
    if (!entry) throw new NotFoundException("模板不存在");
    const { template, fieldBindings, paginationSettings, remark } = entry.row;
    return {
      ...summary(scope, entry.row, entry.updatedBy),
      template,
      fieldBindings,
      paginationSettings,
      remark,
    };
  }
  async available(orgId: string, q: AvailableQuery): Promise<AvailablePage> {
    const { page, pageSize, sceneCode } = q;
    const rows = await this.db
      .select()
      .from(t)
      .where(and(visible(orgId), eq(t.enabled, true), eq(t.sceneCode, sceneCode)));
    const choices = rows
      .filter((row) => !inspectDraft(row).length)
      .sort(rankTemplates)
      .map(candidate);
    return {
      page,
      pageSize,
      total: choices.length,
      preferredTemplate: choices[0] ?? null,
      items: choices.slice((page - 1) * pageSize, page * pageSize),
    };
  }
}
