import { chatSpaces } from "@xpense/shared";
import { z } from "zod";
import { billingPage } from "./subscription.dto.js";

const page = billingPage.omit({ keyword: true });
/** 计费主体始终按当前身份和空间解析。 */
export const myUsageSchema = z.strictObject({
  scope: z.enum(chatSpaces),
  periodId: z.uuid().optional(),
});
export const myPeriodSchema = page.extend({ scope: z.enum(chatSpaces) });
export const myConversationSchema = myPeriodSchema.extend({ periodId: z.uuid() });
export type MyUsageQuery = z.output<typeof myUsageSchema>;
export type MyPeriodQuery = z.output<typeof myPeriodSchema>;
export type MyConversationQuery = z.output<typeof myConversationSchema>;

/** 组织用量按回复受理时的组织当地日筛选，起止均包含。 */
export const orgUsageSchema = billingPage
  .extend({
    memberId: z.uuid().optional(),
    scope: z.enum(["personal", "organization"]).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to);
export type OrgUsageQuery = z.output<typeof orgUsageSchema>;
