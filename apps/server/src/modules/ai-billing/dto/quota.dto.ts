import { z } from "zod";
import { aiCommandSchema, aiVersionedCommandSchema } from "./ai-command.dto.js";
import { billingInteger, billingPage, remarkSchema, serviceCommand } from "./subscription.dto.js";
/** 只写角色按具体动作查询目标，禁止通过查询参数提升权限。 */
export const quotaQuerySchema = billingPage.extend({ userId: z.uuid().optional() });
export const targetQuerySchema = quotaQuerySchema.extend({
  action: z.enum(["update", "batch_update"]),
});
export type QuotaQuery = z.output<typeof quotaQuerySchema>;
export type TargetQuery = z.output<typeof targetQuerySchema>;

/** null 清除配置，零表示明确设置为零。长期调整默认保留本期临时值。 */
const quotaOptions = {
  limit: billingInteger.nullable(),
  duration: z.enum(["longTerm", "temporary"]),
  keepTemporary: z.boolean().default(true),
  remark: remarkSchema.optional(),
};
export const quotaUpdateSchema = aiVersionedCommandSchema.extend({
  ...quotaOptions,
  userId: z.uuid(),
  periodId: z.uuid(),
});
export type QuotaUpdateDto = z.output<typeof quotaUpdateSchema>;

/** 平台单独指定组织调额的适用账期，或调整组织内某个成员的最高上限。 */
export const organizationAdjustmentSchema = serviceCommand.extend({
  monthTokens: billingInteger,
  timing: z.enum(["immediate", "next", "current"]),
  remark: remarkSchema.optional(),
});
export const memberCapSchema = serviceCommand.extend({
  userId: z.uuid(),
  limit: billingInteger.nullable(),
  remark: remarkSchema.optional(),
});
export type OrganizationAdjustment = z.output<typeof organizationAdjustmentSchema>;
export type MemberCap = z.output<typeof memberCapSchema>;

/** 仅预览当前页明确选择的成员。服务端保存预览，确认时不再接收可篡改的目标或配置。 */
export const batchSelectionSchema = z.strictObject({
  ...quotaOptions,
  userIds: z.array(z.uuid()).min(1).max(100),
});
export const applyQuotaBatchSchema = aiCommandSchema.extend({ previewId: z.uuid() });
export type BatchSelectionDto = z.output<typeof batchSelectionSchema>;
export type ApplyQuotaBatchDto = z.output<typeof applyQuotaBatchSchema>;
