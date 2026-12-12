import { personalToday } from "@xpense/shared";
import { z } from "zod";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import {
  listPersonalEntriesSchema,
  personalMonthSchema,
} from "../personal-bookkeeping/dto/personal-entry-query.dto.js";
import type { PersonalEntriesService } from "../personal-bookkeeping/personal-entries.service.js";
import type { PersonalStatisticsService } from "../personal-bookkeeping/personal-statistics.service.js";
import { resolveRange } from "./chat-query-range.js";

const listInput = listPersonalEntriesSchema
  .safeExtend({ recentDays: z.int().positive().max(36600).optional() })
  .refine((v) => !v.recentDays || (!v.dateFrom && !v.dateTo));
export function personalChatTools(
  entries: PersonalEntriesService,
  statistics: PersonalStatisticsService,
) {
  const today = personalToday(new Date());
  return {
    today,
    definitions: [
      {
        name: "list_personal_entries",
        description:
          "查本人记账明细。最近 N 天用 recentDays，含今天。退款仅为个人支出退款，不是租赁退款。",
        inputSchema: listInput,
      },
      {
        name: "personal_monthly",
        description: "本人自然月收支和退款全量统计，month 格式 YYYY-MM。明确对比月份时分别查询。",
        inputSchema: personalMonthSchema,
      },
    ],
    async execute(auth: SessionAuthContext, name: string, input: unknown) {
      if (name === "personal_monthly") {
        const parsed = personalMonthSchema.safeParse(input);
        return parsed.success ? statistics.monthly(auth, parsed.data) : { status: "invalid_input" };
      }
      const parsed = listInput.safeParse(input);
      if (!parsed.success) return { status: "invalid_input" };
      const { recentDays, ...query } = parsed.data;
      if (recentDays) {
        const range = resolveRange({ kind: "recent", days: recentDays }, today);
        query.dateFrom = range.startDate;
        query.dateTo = range.endDate;
      }
      const result = await entries.list(auth, query);
      return {
        source: "personal",
        dateFrom: query.dateFrom,
        dateTo: query.dateTo,
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
        items: result.items.map(
          ({
            id,
            kind,
            amountMinor,
            currencyCode,
            categoryKey,
            occurredOn,
            originalEntryId,
            refundableMinor,
          }) => ({
            id,
            kind,
            amountMinor,
            currencyCode,
            categoryKey,
            occurredOn,
            originalEntryId,
            refundableMinor,
          }),
        ),
      };
    },
  };
}
