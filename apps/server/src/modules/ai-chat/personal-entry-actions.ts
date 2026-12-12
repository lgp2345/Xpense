import { BadRequestException, ConflictException } from "@nestjs/common";
import type { PersonalEntry } from "@xpense/shared";
import { z } from "zod";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import {
  createPersonalEntrySchema,
  updatePersonalEntrySchema,
} from "../personal-bookkeeping/dto/personal-entry.dto.js";
import type { PersonalEntriesService } from "../personal-bookkeeping/personal-entries.service.js";
import { adjustmentSchema, computeTarget } from "./chat-amount-target.js";
import type { TaskRow } from "./chat-task.repository.js";

export function editableFields(row: PersonalEntry) {
  return {
    id: row.id,
    kind: row.kind,
    amountMinor: row.amountMinor,
    occurredOn: row.occurredOn,
    note: row.note,
    ...(row.kind === "refund" ? {} : { categoryKey: row.categoryKey }),
  };
}
export function adjustedPatch(patch: Record<string, unknown>, baseMinor: number) {
  if (!("adjustment" in patch)) return patch;
  const { adjustment, ...rest } = patch;
  const parsed = adjustmentSchema.safeParse(adjustment);
  if (!parsed.success || "amountMinor" in patch)
    throw new BadRequestException("请指定一种金额修改方式");
  return { ...rest, amountMinor: computeTarget({ baseMinor, ...parsed.data }) };
}
export async function executeEntry(
  entries: PersonalEntriesService,
  auth: SessionAuthContext,
  task: TaskRow,
  tx: AppDbTransaction,
) {
  const invalid = () => new ConflictException("请重新核对个人记账预览");
  if (task.action === "entry.create") {
    const input = createPersonalEntrySchema.safeParse(task.values);
    if (!input.success) throw invalid();
    const result = await entries.createInTransaction(auth, input.data, tx);
    return { id: result.id, previousValues: null };
  }
  const id = z.uuid().safeParse(task.values.id);
  if (!id.success) throw invalid();
  const row = await entries.lockForEdit(auth, id.data, tx);
  const current: Record<string, unknown> = editableFields(row);
  if (task.action === "entry.delete") {
    if (Object.keys(current).some((key) => task.values[key] !== current[key]))
      throw new ConflictException("记录已有变化，请重新预览删除");
    await entries.deleteInTransaction(auth, { id: row.id }, tx);
    return { id: row.id, previousValues: null };
  }
  if (task.action !== "entry.update") throw invalid();
  const previousValues: Record<string, unknown> = {};
  const merged = { ...current };
  for (const key of ["amountMinor", "categoryKey", "kind", "occurredOn", "note"]) {
    if (task.origins[key] && task.origins[key] !== "linked") {
      previousValues[key] = current[key];
      merged[key] = task.values[key];
    }
  }
  const input = updatePersonalEntrySchema.safeParse(merged);
  if (!input.success || !Object.keys(previousValues).length) throw invalid();
  await entries.updateInTransaction(auth, input.data, tx);
  return { id: row.id, previousValues };
}
