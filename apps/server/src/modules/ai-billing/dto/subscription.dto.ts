import { z } from "zod";
import { aiVersionedCommandSchema } from "./ai-command.dto.js";

/** 额度和人民币分使用十进制整数字符串，限制在 PostgreSQL bigint 非负区间。 */
export const billingInteger = z
  .string()
  .regex(/^(0|[1-9]\d{0,18})$/)
  .refine((s) => s.length < 19 || s <= "9223372036854775807");
export const remarkSchema = z.string().trim().max(1000);
export const billingPage = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  keyword: z.string().trim().max(100).optional(),
});

/** 平台按当前服务状态、组织名或组织列表中的指定 ID 批量查询。 */
export const subscriptionQuerySchema = billingPage.extend({
  organizationId: z.uuid().optional(),
  organizationIds: z
    .string()
    .transform((s) => s.split(","))
    .pipe(z.array(z.uuid()).min(1).max(100))
    .optional(),
  status: z.enum(["unopened", "active", "expired", "paused"]).optional(),
});
export type SubscriptionQuery = z.output<typeof subscriptionQuerySchema>;
/** 指定组织的当前服务及可选的成员上限分页。 */
export const subscriptionDetailSchema = z.strictObject({
  organizationId: z.uuid(),
  memberPage: z.coerce.number().int().positive().optional(),
  memberPageSize: z.coerce.number().int().min(1).max(100).default(20),
  keyword: z.string().trim().max(100).optional(),
});
export type SubscriptionDetail = z.output<typeof subscriptionDetailSchema>;

/** 采购预览只提交生效日及约定金额，服务终点、应收和优惠均在服务端计算。 */
export const serviceCommand = aiVersionedCommandSchema.extend({ organizationId: z.uuid() });
export const purchaseSchema = serviceCommand.extend({
  mode: z.enum(["open", "renew"]),
  startLocalDate: z.iso.date(),
  months: z.int().min(1).max(120),
  rentFen: billingInteger,
  monthTokens: billingInteger,
  paidFen: billingInteger,
  paidOn: z.iso.date(),
  remark: remarkSchema.optional(),
});
export type PurchaseDto = z.output<typeof purchaseSchema>;

/** 暂停必须说明原因，恢复操作允许补充说明。 */
export const pauseSchema = serviceCommand.extend({ reason: remarkSchema.min(1) });
export const resumeSchema = serviceCommand.extend({ reason: remarkSchema.optional() });
export type StatusDto = z.output<typeof resumeSchema>;
