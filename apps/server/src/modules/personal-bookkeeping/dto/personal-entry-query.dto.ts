import { isPersonalCategoryForKind, personalMonthBounds } from "@xpense/shared";
import { z } from "zod";
import { personalCategorySchema, personalDateSchema } from "./personal-entry.dto.js";
/** 流水查询范围为闭区间；缺省分页，不隐式限制月份。 */
export const listPersonalEntriesSchema = z
  .strictObject({
    id: z.uuid().optional(),
    dateFrom: personalDateSchema.optional(),
    dateTo: personalDateSchema.optional(),
    kind: z.enum(["income", "expense", "refund"]).optional(),
    categoryKey: personalCategorySchema.optional(),
    originalEntryId: z.uuid().optional(),
    page: z.coerce
      .number()
      .int()
      .min(1)
      .max(Number.MAX_SAFE_INTEGER / 100)
      .default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine((v) => !v.dateFrom || !v.dateTo || v.dateFrom <= v.dateTo)
  .refine((v) => !v.kind || !v.categoryKey || isPersonalCategoryForKind(v.kind, v.categoryKey));
/** 月报只接收自然月，拒绝列表筛选混入统计。 */
export const personalMonthSchema = z.strictObject({
  month: z.string().refine((value) => {
    try {
      personalMonthBounds(value);
      return true;
    } catch {
      return false;
    }
  }),
});
export type ListPersonalEntriesDto = z.output<typeof listPersonalEntriesSchema>;
export type PersonalMonthDto = z.output<typeof personalMonthSchema>;
