import { Injectable, NotFoundException } from "@nestjs/common";
import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  exists,
  gte,
  ilike,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import { aiPurgeBatches } from "../../db/schema/ai-cost-action.js";
import { aiPeriods as p } from "../../db/schema/ai-subscription.js";
import { aiModelCalls as c, aiUsageRuns as r } from "../../db/schema/ai-usage.js";
import { aiUsageDays as d } from "../../db/schema/ai-usage-summary.js";
import { users as u } from "../../db/schema/identity.js";
import type { UsageOwner } from "./conversation-usage.repository.js";
import type { MyPeriodQuery, OrgUsageQuery } from "./dto/usage-query.dto.js";

function periodFilter(tx: Tx, owner: UsageOwner) {
  return owner.organizationId
    ? and(
        eq(p.organizationId, owner.organizationId),
        or(
          owner.periodId ? eq(p.id, owner.periodId) : undefined,
          exists(
            tx
              .select({ id: d.userId })
              .from(d)
              .where(
                and(
                  eq(d.userId, owner.userId),
                  eq(d.periodId, p.id),
                  eq(d.organizationId, owner.organizationId),
                ),
              ),
          ),
        ),
      )
    : sql`false`;
}
function filters(organizationId: string, q: OrgUsageQuery, row: typeof d | typeof r) {
  return and(
    eq(row.organizationId, organizationId),
    q.memberId ? eq(row.userId, q.memberId) : undefined,
    q.keyword ? ilike(u.username, `%${q.keyword}%`) : undefined,
    q.scope ? eq(row.scope, q.scope) : undefined,
    q.from ? gte(row.localDate, q.from) : undefined,
    q.to ? lte(row.localDate, q.to) : undefined,
  );
}
const daily = { date: d.localDate, tokens: sql<string>`sum(${d.tokens})::text` };
const member = { memberId: u.id, name: u.username };
@Injectable()
export class UsageQueryRepository {
  async period(tx: Tx, owner: UsageOwner, id: string) {
    const [period] = await tx
      .select({
        periodId: p.id,
        start: p.localStart,
        end: p.localEnd,
        resetAt: p.endAt,
        timezone: p.timezone,
      })
      .from(p)
      .where(and(eq(p.id, id), periodFilter(tx, owner)));
    if (!period) throw new NotFoundException("账期不可访问");
    return period;
  }
  async periods(tx: Tx, owner: UsageOwner, { page, pageSize }: MyPeriodQuery) {
    const where = periodFilter(tx, owner);
    const [n] = await tx.select({ total: count() }).from(p).where(where);
    const items = await tx
      .select({ periodId: p.id, start: p.localStart, end: p.localEnd })
      .from(p)
      .where(where)
      .orderBy(desc(p.startAt), p.id)
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    return { items, total: n?.total ?? 0, page, pageSize };
  }
  async personalTrend(tx: Tx, owner: UsageOwner) {
    if (owner.organizationId && !owner.periodId) return [];
    return tx
      .select(daily)
      .from(d)
      .where(
        and(
          eq(d.userId, owner.userId),
          owner.organizationId
            ? eq(d.organizationId, owner.organizationId)
            : isNull(d.organizationId),
          owner.periodId ? eq(d.periodId, owner.periodId) : isNull(d.periodId),
        ),
      )
      .groupBy(d.localDate)
      .orderBy(d.localDate);
  }
  async organization(tx: Tx, organizationId: string, q: OrgUsageQuery) {
    const { page, pageSize } = q;
    const where = filters(organizationId, q, d);
    const query = tx
      .select({ total: countDistinct(d.userId) })
      .from(d)
      .innerJoin(u, eq(d.userId, u.id))
      .where(where);
    const [n] = await query;
    const items = await tx
      .select({
        ...member,
        messages: sql<number>`sum(${d.messages})`.mapWith(Number),
        tokens: daily.tokens,
      })
      .from(d)
      .innerJoin(u, eq(d.userId, u.id))
      .where(where)
      .groupBy(u.id, u.username)
      .orderBy(u.username, u.id)
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const trend = await tx
      .select(daily)
      .from(d)
      .innerJoin(u, eq(d.userId, u.id))
      .where(where)
      .groupBy(d.localDate)
      .orderBy(d.localDate);
    return { items, page, pageSize, total: n?.total ?? 0, trend };
  }
  async details(tx: Tx, organizationId: string, q: OrgUsageQuery) {
    const { page, pageSize } = q;
    const where = filters(organizationId, q, r);
    const [n] = await tx
      .select({ total: count() })
      .from(c)
      .innerJoin(r, eq(c.replyId, r.id))
      .innerJoin(u, eq(r.userId, u.id))
      .where(where);
    const items = await tx
      .select({
        ...member,
        scope: r.scope,
        model: c.model,
        calledAt: c.calledAt,
        tokens: sql<string | null>`${c.tokens}::text`,
      })
      .from(c)
      .innerJoin(r, eq(c.replyId, r.id))
      .innerJoin(u, eq(r.userId, u.id))
      .where(where)
      .orderBy(desc(c.calledAt), c.id)
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [purge] = await tx
      .select({ cutoff: aiPurgeBatches.cutoff })
      .from(aiPurgeBatches)
      .orderBy(desc(aiPurgeBatches.cutoff))
      .limit(1);
    return {
      items,
      total: n?.total ?? 0,
      page,
      pageSize,
      retentionCutoff: purge?.cutoff?.toISOString() ?? null,
    };
  }
}
