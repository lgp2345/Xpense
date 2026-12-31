import { z } from "zod";
export const paging = {
  page: z.coerce.number().int().positive().catch(1),
  pageSize: z.coerce.number().int().positive().max(100).catch(20),
};
const term = z.string().trim().max(100).optional().catch(undefined);
const day = z.iso.date().optional().catch(undefined);
const dates = { from: day, to: day };
export const usageSearch = (input: unknown) =>
  z
    .object({
      ...paging,
      ...dates,
      keyword: term,
      scope: z.enum(["personal", "organization"]).optional().catch(undefined),
    })
    .parse(input);
export const quotaSearch = (input: unknown) => z.object({ ...paging, keyword: term }).parse(input);
export const subscriptionSearch = (input: unknown) =>
  z
    .object({
      ...paging,
      keyword: term,
      status: z.enum(["unopened", "active", "paused", "expired"]).optional().catch(undefined),
    })
    .parse(input);
export const priceSearch = (raw: unknown) =>
  z.object({ ...paging, provider: term, model: term }).parse(raw);
const platformFilters = {
  ...paging,
  ...dates,
  scope: z.enum(["platform", "organization", "all"]).optional().catch(undefined),
  organizationId: term,
  keyword: term,
};
// 兼容组织列表、用量明细和旧书签中的精确编号，编辑后只保留一个筛选值。
function normalizeOrganization<T extends { organizationId?: string; keyword?: string }>({
  organizationId,
  ...filters
}: T) {
  return organizationId && filters.keyword === undefined
    ? { ...filters, keyword: organizationId }
    : filters;
}
export const reportSearch = (raw: unknown) =>
  normalizeOrganization(z.object(platformFilters).parse(raw));
export const callSearch = (raw: unknown) =>
  normalizeOrganization(
    z
      .object({
        ...platformFilters,
        model: term,
        provider: term,
        status: z
          .enum(["pending", "calculated", "estimated", "unavailable"])
          .optional()
          .catch(undefined),
        reason: term,
      })
      .parse(raw),
  );
