import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  assertTemplateLimits,
  type CreateTemplate,
  type DeleteTemplate,
  inspectDraft,
  type PrintDraft,
  printDraftSchema,
  type UpdateTemplate,
  verifyBackground,
  type WriteResult,
} from "@xpense/shared";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { DatabaseTransactionService } from "../../../db/database-transaction.service.js";
import type { AppDbTransaction } from "../../../db/db.module.js";
import { printTemplates as t } from "../../../db/schema.js";
import { currentDefault, owned } from "./template.repository.js";
import { permits, type Scope } from "./template-scope.js";

export type WriteCommand =
  | { action: "create"; input: CreateTemplate }
  | { action: "update"; input: UpdateTemplate }
  | { action: "delete"; input: DeleteTemplate };
const conflict = () => new ConflictException("模板或默认项已变化，请刷新后重试");
const result = { id: t.id, version: t.version };
function authorize(scope: Scope, cmd: WriteCommand) {
  if (!permits(scope, `print_templates:${cmd.action}`)) throw new ForbiddenException();
  if (cmd.action === "create") {
    const { source, enabled, isDefault, sortOrder } = cmd.input;
    if (source && !permits(scope, "print_templates:read")) throw new ForbiddenException();
    if ((enabled || isDefault || sortOrder !== 0) && !permits(scope, "print_templates:update"))
      throw new ForbiddenException();
  }
}
async function target(tx: AppDbTransaction, scope: Scope, id: string, lock: boolean) {
  const query = tx
    .select()
    .from(t)
    .where(and(eq(t.id, id), or(owned(scope.organizationId), owned(null))));
  const [row] = await (lock ? query.for("update") : query);
  if (!row || row.deletedAt) throw new NotFoundException("模板不存在");
  if (row.organizationId !== scope.organizationId) throw new ForbiddenException();
  return row;
}
async function validateSource(tx: AppDbTransaction, scope: Scope, source: WriteResult) {
  const [row] = await tx
    .select()
    .from(t)
    .where(and(eq(t.id, source.id), or(owned(scope.organizationId), owned(null))))
    .for("share");
  if (!row) throw new NotFoundException("模板不存在");
  if (
    row.deletedAt ||
    row.version !== source.version ||
    (scope.space === "organization" && !row.organizationId && !row.enabled)
  )
    throw conflict();
}
function validate(draft: PrintDraft) {
  if (draft.isDefault && !draft.enabled) throw new BadRequestException("默认模板必须启用");
  const issue = inspectDraft(draft).find((i) => i.kind === "fatal" || draft.enabled);
  if (issue)
    throw new BadRequestException({
      message: "请检查模板组件及字段绑定",
      component: issue.component,
      column: issue.column,
    });
}
@Injectable()
export class TemplateWriteService {
  constructor(private readonly transactions: DatabaseTransactionService) {}
  async write(scope: Scope, cmd: WriteCommand): Promise<WriteResult> {
    authorize(scope, cmd);
    if ("template" in cmd.input && cmd.input.template.backgroundPdf) {
      const { PDFDocument } = await import("@pdfme/pdf-lib");
      try {
        assertTemplateLimits(cmd.input);
        await verifyBackground(PDFDocument, cmd.input.template);
      } catch (e) {
        throw new BadRequestException(e instanceof Error ? e.message : "PDF 底图无效");
      }
    }
    try {
      return await this.transactions.run((tx) => this.apply(tx, scope, cmd));
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      if (
        cause &&
        typeof cause === "object" &&
        "code" in cause &&
        cause.code === "23505" &&
        "constraint_name" in cause &&
        ["print_templates_system_default_idx", "print_templates_org_default_idx"].includes(
          String(cause.constraint_name),
        )
      )
        throw conflict();
      throw error;
    }
  }
  private async apply(tx: AppDbTransaction, scope: Scope, cmd: WriteCommand) {
    const { organizationId, actorUserId } = scope;
    const original = cmd.action === "create" ? null : await target(tx, scope, cmd.input.id, false);
    // 按固定顺序锁住新旧场景，空集合也能串行；再读目标以防等待期间发生修改。
    const scenes = new Set(original ? [original.sceneCode] : []);
    if ("sceneCode" in cmd.input) scenes.add(cmd.input.sceneCode);
    for (const scene of [...scenes].sort()) {
      const key = `print:${organizationId ?? "system"}:${scene}`;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key},0))`);
    }
    const row = cmd.action === "create" ? null : await target(tx, scope, cmd.input.id, true);
    if (cmd.action !== "create" && row?.version !== cmd.input.expectedVersion) throw conflict();
    const audit = { updatedByUserId: actorUserId, updatedAt: new Date() };
    const changes = { ...audit, version: sql`${t.version}+1` };
    if (cmd.action === "delete") {
      const [deleted] = await tx
        .update(t)
        .set({ ...changes, isDefault: false, enabled: false, deletedAt: audit.updatedAt })
        .where(and(eq(t.id, cmd.input.id), owned(organizationId), isNull(t.deletedAt)))
        .returning(result);
      if (!deleted) throw conflict();
      return deleted;
    }
    if (cmd.action === "create" && cmd.input.source)
      await validateSource(tx, scope, cmd.input.source);
    const draft = printDraftSchema.strip().parse({ ...row, ...cmd.input });
    if (!draft.enabled && !cmd.input.isDefault) draft.isDefault = false;
    validate(draft);
    if (cmd.input.isDefault) {
      const current = await currentDefault(tx, organizationId, draft.sceneCode);
      const expected = cmd.input.expectedDefault;
      if (
        expected === undefined ||
        current?.id !== expected?.id ||
        current?.version !== expected?.version
      )
        throw conflict();
      if (current && current.id !== row?.id)
        await tx
          .update(t)
          .set({ ...changes, isDefault: false })
          .where(and(eq(t.id, current.id), owned(organizationId), isNull(t.deletedAt)));
    }
    const [saved] = row
      ? await tx
          .update(t)
          .set({ ...draft, ...changes })
          .where(and(eq(t.id, row.id), owned(organizationId), isNull(t.deletedAt)))
          .returning(result)
      : await tx
          .insert(t)
          .values({ ...draft, ...audit, createdByUserId: actorUserId, organizationId })
          .returning(result);
    if (!saved) throw conflict();
    return saved;
  }
}
