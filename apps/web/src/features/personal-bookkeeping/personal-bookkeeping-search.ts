import {
  isPersonalCalendarDate,
  isPersonalCategoryForKind,
  PERSONAL_CATEGORIES,
  type PersonalEntryListQuery,
  personalMonthBounds,
  personalToday,
} from "@xpense/shared";
import { z } from "zod";
export type PersonalBookkeepingSearch = PersonalEntryListQuery & {
  summaryMonth: string;
  page: number;
  pageSize: number;
};
export function normalizePersonalBookkeepingSearch(
  input: Record<string, unknown>,
  now: Date = new Date(),
): PersonalBookkeepingSearch {
  let month =
    typeof input.summaryMonth === "string" ? input.summaryMonth : personalToday(now).slice(0, 7);
  try {
    personalMonthBounds(month);
  } catch {
    month = personalToday(now).slice(0, 7);
  }
  const bounds = personalMonthBounds(month);
  const kind = z
    .enum(["income", "expense", "refund"])
    .optional()
    .catch(undefined)
    .parse(input.kind);
  let categoryKey = z
    .enum(PERSONAL_CATEGORIES.map((c) => c.key))
    .optional()
    .catch(undefined)
    .parse(input.categoryKey);
  if (kind && categoryKey && !isPersonalCategoryForKind(kind, categoryKey)) categoryKey = undefined;
  const date = (v: unknown, fallback: string) =>
    v === "" ? "" : typeof v === "string" && isPersonalCalendarDate(v) ? v : fallback;
  const originalEntryId = z.uuid().optional().catch(undefined).parse(input.originalEntryId);
  let dateFrom = date(input.dateFrom, bounds.dateFrom),
    dateTo = date(input.dateTo, bounds.dateTo);
  if (originalEntryId) {
    dateFrom = "";
    dateTo = "";
  }
  if (dateFrom && dateTo && dateFrom > dateTo) {
    dateFrom = bounds.dateFrom;
    dateTo = bounds.dateTo;
  }
  return {
    summaryMonth: month,
    dateFrom,
    dateTo,
    kind,
    categoryKey,
    originalEntryId,
    page: z.coerce
      .number()
      .int()
      .min(1)
      .max(Math.floor(Number.MAX_SAFE_INTEGER / 100))
      .catch(1)
      .parse(input.page),
    pageSize: z.coerce.number().int().min(1).max(100).catch(20).parse(input.pageSize),
  };
}
