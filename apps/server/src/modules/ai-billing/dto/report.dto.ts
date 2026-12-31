import { z } from "zod";
import { billingPage } from "./subscription.dto.js";

/** 报表起止日期均含当日，指定组织时不能同时选择平台自用。 */
const filters = z.strictObject({
  scope: z.enum(["all", "organization", "platform"]).optional(),
  keyword: billingPage.shape.keyword,
  organizationId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
export type ReportFilters = z.output<typeof filters>;
const valid = (q: ReportFilters) =>
  (!q.from || !q.to || q.from <= q.to) &&
  !(q.scope === "platform" && (q.organizationId || q.keyword));
export const overviewQuery = filters.refine(valid);
const paged = filters.extend(billingPage.omit({ keyword: true }).shape);
export const usageQuery = paged.refine(valid);
const term = z.string().trim().max(255).optional();
/** 调用明细只开放计量维度，不返回消息正文。 */
export const callQuery = paged
  .extend({
    provider: term,
    model: term,
    reason: term,
    status: z.enum(["calculated", "estimated", "pending", "unavailable"]).optional(),
  })
  .refine(valid);
export type ReportQuery = z.output<typeof usageQuery>;
export type CallQuery = z.output<typeof callQuery>;
