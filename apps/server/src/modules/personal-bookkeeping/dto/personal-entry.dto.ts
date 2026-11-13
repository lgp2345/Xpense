import {
  isPersonalCalendarDate,
  isPersonalCategoryForKind,
  PERSONAL_CATEGORIES,
} from "@xpense/shared";
import { z } from "zod";
export const personalCategorySchema = z.enum(PERSONAL_CATEGORIES.map((c) => c.key));
export const personalDateSchema = z.string().refine(isPersonalCalendarDate);
/** 统一整数分、业务日期及备注空值；拒绝所有客户端所有权字段。 */
const fields = {
  amountMinor: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  occurredOn: personalDateSchema,
  note: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => v || null),
};
const ordinary = {
  ...fields,
  kind: z.enum(["income", "expense"]),
  categoryKey: personalCategorySchema,
};
/** 新增退款的分类只能由原消费继承。 */
export const createPersonalEntrySchema = z.union([
  z.strictObject(ordinary).refine((v) => isPersonalCategoryForKind(v.kind, v.categoryKey)),
  z.strictObject({ ...fields, kind: z.literal("refund"), originalEntryId: z.uuid() }),
]);
/** 编辑退款不可改绑或改变种类，普通收支种类转换由事务规则复核。 */
export const updatePersonalEntrySchema = z.union([
  z
    .strictObject({ ...ordinary, id: z.uuid() })
    .refine((v) => isPersonalCategoryForKind(v.kind, v.categoryKey)),
  z.strictObject({ ...fields, id: z.uuid(), kind: z.literal("refund") }),
]);
/** 软删除仅接收记录标识。 */
export const deletePersonalEntrySchema = z.strictObject({ id: z.uuid() });
export type CreatePersonalEntryDto = z.output<typeof createPersonalEntrySchema>;
export type UpdatePersonalEntryDto = z.output<typeof updatePersonalEntrySchema>;
export type DeletePersonalEntryDto = z.output<typeof deletePersonalEntrySchema>;
