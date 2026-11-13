import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import {
  type PersonalCategoryKey,
  type PersonalEntryKind,
  type PersonalMonthlySummary,
  personalMonthBounds,
} from "@xpense/shared";
import { sql } from "drizzle-orm";
import type { AppDb } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";

function safe(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < -BigInt(Number.MAX_SAFE_INTEGER))
    throw new BadRequestException({ code: "VALIDATION_FAILED", message: "统计金额超出支持范围" });
  return Number(value);
}
@Injectable()
export class PersonalStatisticsRepository {
  constructor(@Inject(DB) private readonly db: AppDb) {}
  async monthly(userId: string, month: string): Promise<PersonalMonthlySummary> {
    const bounds = personalMonthBounds(month);
    const rows = await this.db.execute(
      sql`SELECT kind,category_key AS "categoryKey",sum(amount_minor)::text AS amount FROM personal_entries WHERE user_id=${userId} AND deleted_at IS NULL AND occurred_on BETWEEN ${bounds.dateFrom}::date AND ${bounds.dateTo}::date GROUP BY kind,category_key ORDER BY category_key,kind`,
    );
    let income = 0n,
      expense = 0n,
      refund = 0n;
    const categories = new Map<PersonalCategoryKey, { amount: bigint; refund: bigint }>();
    for (const row of rows as unknown as {
      kind: PersonalEntryKind;
      categoryKey: PersonalCategoryKey;
      amount: string;
    }[]) {
      const amount = BigInt(row.amount);
      if (row.kind === "income") {
        income += amount;
        continue;
      }
      const category = categories.get(row.categoryKey) ?? { amount: 0n, refund: 0n };
      if (row.kind === "expense") {
        expense += amount;
        category.amount += amount;
      } else {
        refund += amount;
        category.refund += amount;
      }
      categories.set(row.categoryKey, category);
    }
    return {
      month,
      currencyCode: "CNY",
      incomeMinor: safe(income),
      expenseMinor: safe(expense),
      refundMinor: safe(refund),
      netExpenseMinor: safe(expense - refund),
      netMinor: safe(income - expense + refund),
      expenseByCategory: [...categories].map(([categoryKey, c]) => ({
        categoryKey,
        amountMinor: safe(c.amount),
        refundMinor: safe(c.refund),
        netExpenseMinor: safe(c.amount - c.refund),
      })),
    };
  }
}
