import { standardTemplates } from "@xpense/shared";
import type { AppDbTransaction } from "./db.module.js";
import { printTemplates } from "./schema.js";

/** 固定 ID 保留管理员编辑和删除记录。默认项被占用时只尝试新增普通模板。 */
export async function seedPrintTemplates(tx: AppDbTransaction, actorUserId: string): Promise<void> {
  for (const { id, draft } of standardTemplates()) {
    const values = {
      ...draft,
      id,
      organizationId: null,
      createdByUserId: actorUserId,
      updatedByUserId: actorUserId,
    };
    const [inserted] = await tx
      .insert(printTemplates)
      .values(values)
      .onConflictDoNothing()
      .returning({ id: printTemplates.id });
    if (!inserted)
      await tx
        .insert(printTemplates)
        .values({ ...values, isDefault: false })
        .onConflictDoNothing({ target: printTemplates.id });
  }
}
