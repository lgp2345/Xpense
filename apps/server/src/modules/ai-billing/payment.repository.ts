import { Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import { aiPaymentEvents as events, aiRevenueDays as revenue } from "../../db/schema/ai-payment.js";
import type { aiPeriods } from "../../db/schema/ai-subscription.js";
import type { DailyShare } from "./allocation.rules.js";

export type PaymentRow = typeof events.$inferSelect;

@Injectable()
export class PaymentRepository {
  async append(tx: Tx, entry: typeof events.$inferInsert) {
    const [row] = await tx.insert(events).values(entry).returning();
    if (!row) throw new Error("未生成资金凭证");
    return row;
  }
  async allocate(
    tx: Tx,
    event: PaymentRow,
    periods: (typeof aiPeriods.$inferSelect)[],
    shares: DailyShare[],
  ) {
    const ids = new Map(periods.map((p) => [p.ordinal, p.id]));
    // 分批写日分摊以限制长约的 PostgreSQL 参数数量，调用者统一控制事务。
    for (let i = 0; i < shares.length; i += 500) {
      await tx.insert(revenue).values(
        shares.slice(i, i + 500).map(({ ordinal, ...day }) => ({
          ...day,
          organizationId: event.organizationId,
          subscriptionId: event.subscriptionId,
          sourceEventId: event.id,
          version: event.version,
          periodId: ids.get(ordinal) ?? null,
        })),
      );
    }
  }

  async cashByOrganization(tx: Tx, start: string, end: string, organizationId?: string) {
    // 更正必须先替代原记录，再按有效业务日期过滤。否则跨月更正会重复计入现金。
    const rows = await tx.execute<{ organization_id: string; paid: string; refunded: string }>(sql`
 with effective as (
 select distinct on (coalesce(original_event_id,id)) organization_id,kind,business_date,amount_fen
 from ${events} ${organizationId ? sql`where organization_id=${organizationId}` : sql``}
 order by coalesce(original_event_id,id),version desc
 )
 select organization_id,
 coalesce(sum(amount_fen) filter(where kind in ('receipt','correct-receipt')),0)::text as paid,
 coalesce(sum(amount_fen) filter(where kind in ('refund','correct-refund')),0)::text as refunded
 from effective where business_date>=${start} and business_date<${end} group by organization_id`);
    return rows.map((row) => ({
      organizationId: row.organization_id,
      paidFen: BigInt(row.paid),
      refundFen: BigInt(row.refunded),
    }));
  }
  async cash(tx: Tx, start: string, end: string, organizationId?: string) {
    const rows = await this.cashByOrganization(tx, start, end, organizationId);
    return rows.reduce(
      (total, row) => ({
        paidFen: total.paidFen + row.paidFen,
        refundFen: total.refundFen + row.refundFen,
      }),
      { paidFen: 0n, refundFen: 0n },
    );
  }
}
