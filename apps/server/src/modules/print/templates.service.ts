import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { layoutSchema, type TemplateRequest, type TemplateResult } from "@xpense/shared";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { AuthContext } from "../../common/auth/auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { printHidden, printVersions, printTemplates as templates } from "../../db/schema.js";
import { AccessService } from "../iam/access.service.js";
import { PrintRepository } from "./print.repository.js";
import { canManage } from "./print-policy.js";

@Injectable()
export class TemplatesService {
  constructor(
    private readonly transactions: DatabaseTransactionService,
    private readonly repo: PrintRepository,
    private readonly access: AccessService,
  ) {}
  run(auth: AuthContext, input: TemplateRequest): Promise<TemplateResult> {
    const { organizationId } = auth;
    const { propertyId, action } = input;
    this.access.assertPermission(auth, "print_templates:read");
    if (!canManage(auth, propertyId)) throw new ForbiddenException("无权管理该范围");
    return this.transactions.run(async (tx) => {
      await this.repo.lock(tx, organizationId);
      if (propertyId) await this.repo.property(tx, organizationId, propertyId);
      await this.repo.initialize(tx, organizationId);
      const load = async () => {
        const rows = await this.repo.list(tx, organizationId, propertyId);
        return rows.map(({ organizationId: _, ...r }) => ({
          ...r,
          updatedAt: r.updatedAt.toISOString(),
        }));
      };
      const items = await load();
      if (action === "list") return { items };
      const row = items.find((t) => t.id === input.id);
      if (!row) throw new NotFoundException("模板不存在");
      const ownsScope = row.propertyId === propertyId;
      const target = and(eq(templates.organizationId, organizationId), eq(templates.id, row.id));
      if (action === "history") {
        if (!ownsScope) throw new ForbiddenException("不能查看上级版本");
        const versions = await tx
          .select()
          .from(printVersions)
          .where(
            and(
              eq(printVersions.organizationId, organizationId),
              eq(printVersions.templateId, row.id),
            ),
          )
          .orderBy(desc(printVersions.version));
        return {
          items,
          versions: versions.map(({ version, author, layout, createdAt }) => ({
            version,
            author,
            layout,
            createdAt: createdAt.toISOString(),
          })),
        };
      }
      this.access.assertPermission(
        auth,
        action === "publish" || action === "configure"
          ? "print_templates:publish"
          : "print_templates:edit",
      );
      if (input.revision !== row.revision)
        throw new ConflictException(`模板已由${row.updatedBy}更新，请保留当前内容并重新加载`);
      const actor = await this.repo.actor(tx, auth.userId);
      const stamp = { updatedBy: actor, updatedAt: new Date(), revision: row.revision + 1 };
      if (action === "copy") {
        await tx.insert(templates).values({
          organizationId,
          propertyId,
          name: input.name,
          creator: actor,
          updatedBy: actor,
          draft: input.layout,
        });
      } else if (action === "configure" && input.key === "hidden") {
        if (!propertyId || ownsScope) throw new BadRequestException("只能在房产内隐藏继承模板");
        if (input.value)
          await tx
            .insert(printHidden)
            .values({ organizationId, propertyId, templateId: row.id })
            .onConflictDoNothing();
        else
          await tx
            .delete(printHidden)
            .where(
              and(
                eq(printHidden.organizationId, organizationId),
                eq(printHidden.propertyId, propertyId),
                eq(printHidden.templateId, row.id),
              ),
            );
      } else {
        if (!ownsScope) throw new ForbiddenException("请先复制为房产模板");
        if (action === "configure") {
          if (input.value && !row.published) throw new BadRequestException("请先发布模板");
          if (input.key === "isDefault" && input.value) {
            if (!row.enabled) throw new BadRequestException("请先启用模板");
            await tx
              .update(templates)
              .set({ isDefault: false })
              .where(
                and(
                  eq(templates.organizationId, organizationId),
                  propertyId ? eq(templates.propertyId, propertyId) : isNull(templates.propertyId),
                  eq(templates.isDefault, true),
                ),
              );
          }
          await tx
            .update(templates)
            .set({ ...stamp, [input.key]: input.value })
            .where(target);
        } else {
          if (row.builtIn) throw new ForbiddenException("请复制基础模板后编辑");
          if (action === "publish") {
            const version = row.published + 1;
            const layout = layoutSchema.parse(row.draft);
            await tx
              .insert(printVersions)
              .values({ organizationId, templateId: row.id, version, layout, author: actor });
            await tx
              .update(templates)
              .set({ ...stamp, published: version })
              .where(target);
          } else {
            const draft =
              action === "restore"
                ? await this.repo.version(tx, organizationId, row.id, input.version)
                : input.layout;
            if (draft.width !== row.draft.width || draft.height !== row.draft.height)
              throw new BadRequestException("更改纸型请先复制模板");
            await tx
              .update(templates)
              .set({ ...stamp, draft, ...(action === "save" ? { name: input.name } : {}) })
              .where(target);
          }
        }
      }
      return { items: await load() };
    });
  }
}
