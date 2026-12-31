import { Injectable } from "@nestjs/common";
import { and, count, desc, eq, gte, ilike, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import { aiModelCalls as c, aiUsageRuns as r } from "../../db/schema/ai-usage.js";
import { organizations as o } from "../../db/schema/identity.js";
import type { CallQuery, ReportFilters, ReportQuery } from "./dto/report.dto.js";
import { organizationFilter } from "./organization-filter.js";
import { localMidnight } from "./period.rules.js";

type Totals = {
  id: string | null;
  name: string | null;
  paid: string;
  refunded: string;
  revenue: string;
  calculated: string | null;
  estimated: string | null;
  pending: number;
  unavailable: number;
  tokens: string;
  platform_cost: string | null;
  platform_tokens: string;
  calls: number;
};
@Injectable()
export class ReportRepository {
  async totals(tx: Tx, q: ReportFilters, page?: ReportQuery) {
    const range = (column: string) =>
      sql`${sql.raw(column)} between ${q.from ?? "0001-01-01"} and ${q.to ?? "9999-12-31"}`;
    const scope = and(
      q.organizationId
        ? sql`org=${q.organizationId}`
        : q.scope === "platform"
          ? sql`org is null`
          : q.scope === "organization"
            ? sql`org is not null`
            : sql`true`,
      q.keyword
        ? sql`org in (select ${o.id} from ${o} where ${organizationFilter(q.keyword)})`
        : undefined,
    );
    // 每个来源独立聚合，避免把收款乘以调用次数。更正先替代后筛选。
    const base = sql`with effective as (
 select distinct on(coalesce(original_event_id,id)) organization_id org,kind,business_date,amount_fen from ai_payment_events order by coalesce(original_event_id,id),version desc
 ), ledger as (
 select org,sum(amount_fen) filter(where kind in ('receipt','correct-receipt')) paid,sum(amount_fen) filter(where kind in ('refund','correct-refund')) refunded,0 revenue,null::numeric calc,null::numeric est,0 pending,0 unavailable,0 tokens,0 calls from effective where ${range("business_date")} group by org
 union all
 select d.organization_id,0,0,sum(d.amount_fen),null,null,0,0,0,0 from ai_revenue_days d join ai_subscriptions s on s.id=d.subscription_id and s.payment_version=d.version where ${range("d.beijing_date")} group by d.organization_id
 union all
 select organization_id,0,0,0,sum(cost) filter(where status='calculated'),sum(cost) filter(where status='estimated'),sum(calls) filter(where status='pending'),sum(calls) filter(where status='unavailable'),sum(tokens),sum(calls) from ai_model_cost_days where calls>0 and ${range("beijing_date")} group by organization_id
 ), scoped as (select * from ledger where ${scope})`;
    const totals = sql`coalesce(sum(paid),0)::text paid,coalesce(sum(refunded),0)::text refunded,coalesce(sum(revenue),0)::text revenue,sum(calc)::text calculated,sum(est)::text estimated,coalesce(sum(pending),0)::int pending,coalesce(sum(unavailable),0)::int unavailable,coalesce(sum(tokens),0)::text tokens,coalesce(sum(calls),0)::int calls,
 (sum(coalesce(calc,0)+coalesce(est,0)) filter(where org is null and (calc is not null or est is not null)))::text platform_cost,coalesce(sum(tokens) filter(where org is null),0)::text platform_tokens`;
    if (!page)
      return {
        rows: await tx.execute<Totals>(sql`${base} select null id,null name,${totals} from scoped`),
        total: 1,
      };
    const [size] = await tx.execute<{ n: number }>(
      sql`${base} select count(*)::int n from (select org from scoped group by org) groups_by_org`,
    );
    const rows = await tx.execute<Totals>(
      sql`${base} select org id,o.name,${totals} from scoped left join organizations o on o.id=org group by org,o.name order by org nulls first limit ${page.pageSize} offset ${(page.page - 1) * page.pageSize}`,
    );
    return { rows, total: size?.n ?? 0 };
  }
  async calls(tx: Tx, q: CallQuery) {
    const org = r.organizationId;
    const where = and(
      q.organizationId
        ? eq(org, q.organizationId)
        : q.scope === "platform"
          ? isNull(org)
          : q.scope === "organization"
            ? isNotNull(org)
            : undefined,
      q.keyword ? organizationFilter(q.keyword) : undefined,
      q.from ? gte(c.calledAt, localMidnight(q.from, "Asia/Shanghai")) : undefined,
      q.to
        ? lt(
            c.calledAt,
            localMidnight(
              Temporal.PlainDate.from(q.to).add({ days: 1 }).toString(),
              "Asia/Shanghai",
            ),
          )
        : undefined,
      q.provider ? eq(c.provider, q.provider) : undefined,
      q.model ? ilike(c.model, `%${q.model}%`) : undefined,
      q.status ? eq(c.status, q.status) : undefined,
      q.reason ? ilike(c.reason, `%${q.reason}%`) : undefined,
    );
    const join = eq(c.replyId, r.id);
    const [size] = await tx
      .select({ n: count() })
      .from(c)
      .innerJoin(r, join)
      .leftJoin(o, eq(o.id, org))
      .where(where);
    const items = await tx
      .select({
        id: c.id,
        version: c.version,
        organizationId: org,
        organizationName: o.name,
        calledAt: c.calledAt,
        provider: c.provider,
        model: c.model,
        priceVersionId: c.priceVersionId,
        tokens: sql<string | null>`${c.tokens}::text`,
        cost: c.cost,
        status: c.status,
        reason: c.reason,
      })
      .from(c)
      .innerJoin(r, join)
      .leftJoin(o, eq(o.id, org))
      .where(where)
      .orderBy(desc(c.calledAt), c.id)
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize);
    return { items, total: size?.n ?? 0, page: q.page, pageSize: q.pageSize };
  }
}
