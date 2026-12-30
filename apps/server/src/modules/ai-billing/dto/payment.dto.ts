import { z } from "zod";
import { billingInteger, billingPage, remarkSchema, serviceCommand } from "./subscription.dto.js";
/** 收费记录按组织及订阅分页。 */
export const paymentQuery = billingPage.extend({
  organizationId: z.uuid().optional(),
  subscriptionId: z.uuid().optional(),
});
export type PaymentQuery = z.output<typeof paymentQuery>;
/** 金额按分登记。截止日含当天，收款更正不允许更改服务时间。 */
const entry = serviceCommand.extend({
  subscriptionId: z.uuid(),
  amountFen: billingInteger,
  businessDate: z.iso.date(),
  reason: remarkSchema.min(1),
});
export const paymentChange = z.discriminatedUnion("kind", [
  entry.extend({ kind: z.literal("correct-receipt"), originalEventId: z.uuid() }),
  entry.extend({
    kind: z.literal("refund"),
    amountFen: billingInteger.refine((v) => v !== "0"),
    serviceEnd: z.iso.date(),
  }),
  entry.extend({
    kind: z.literal("correct-refund"),
    originalEventId: z.uuid(),
    serviceEnd: z.iso.date(),
  }),
]);
export type PaymentChangeDto = z.output<typeof paymentChange>;
