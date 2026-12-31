import { Injectable, NotFoundException } from "@nestjs/common";
import type { AiServiceStatus } from "@xpense/shared";
import { and, count, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import type { AppDbTransaction } from "../../db/db.module.js";
import {
  aiServiceEvents as e,
  aiPeriods as p,
  aiSubscriptions as s,
} from "../../db/schema/ai-subscription.js";
import { organizations as o } from "../../db/schema/identity.js";
import type { SubscriptionQuery } from "./dto/subscription.dto.js";
import { organizationFilter } from "./organization-filter.js";
import { localDateAt, type PeriodWindow } from "./period.rules.js";

export type SubscriptionView = {
  organizationId: string;
  organizationName: string;
  timezone: string;
  version: number;
  status: AiServiceStatus;
  periodId: string | null;
  subscriptionId: string | null;
  localStart: string | null;
  localEnd: string | null;
  expiresOn: string | null;
  remainingDays: number | null;
  rentFen: string | null;
  monthTokens: string | null;
  nextStart: string;
  anchorDay: number | null;
};

type Tx = AppDbTransaction;
type Contract = typeof s.$inferSelect;
type Period = typeof p.$inferSelect;

/** 只沿连续的合约计算到期提醒，避免把退款留下的空档显示为有效服务。 */
export function projectSubscription(
  org: { id: string; name: string; timezone: string; version: number; status: AiServiceStatus },
  contracts: Contract[],
  period: Period | undefined,
  at: Date,
): SubscriptionView {
  const active = contracts.find((row) => row.id === period?.subscriptionId);
  const current = active ?? contracts.findLast((row) => row.startAt <= at);
  let tail = current;
  for (const row of contracts) {
    if (
      tail &&
      row.startAt.getTime() === tail.effectiveEnd.getTime() &&
      row.effectiveEnd > tail.effectiveEnd
    )
      tail = row;
  }
  const timezone = active?.timezone ?? org.timezone;
  const today = localDateAt(at, timezone);
  const expiresOn = tail ? localDateAt(tail.effectiveEnd, tail.timezone) : null;
  return {
    organizationId: org.id,
    organizationName: org.name,
    timezone,
    version: org.version,
    status: org.status,
    periodId: period?.id ?? null,
    subscriptionId: current?.id ?? null,
    localStart: current?.localStart ?? null,
    localEnd: current?.localEnd ?? null,
    expiresOn,
    remainingDays: expiresOn
      ? Math.max(0, Temporal.PlainDate.from(today).until(expiresOn).days)
      : null,
    rentFen: current?.rentFen.toString() ?? null,
    monthTokens: (period?.monthTokens ?? current?.monthTokens)?.toString() ?? null,
    nextStart: active && expiresOn ? expiresOn : today,
    anchorDay: active ? (tail?.anchorDay ?? null) : null,
  };
}

@Injectable()
export class SubscriptionRepository {
  async lock(tx: Tx, id: string) {
    const [row] = await tx.select({ id: o.id }).from(o).where(eq(o.id, id)).for("update");
    if (!row) throw new NotFoundException("组织不存在");
  }
  async read(tx: Tx, organizationId: string, at: Date): Promise<SubscriptionView> {
    const [item] = (await this.list(tx, { organizationId, page: 1, pageSize: 1 }, at)).items;
    if (!item) throw new NotFoundException("组织不存在");
    return item;
  }
  async list(tx: Tx, query: SubscriptionQuery, at: Date) {
    const { page, pageSize, organizationId, organizationIds, status, keyword } = query;
    // 先根据有效区间和最近一次暂停/恢复过滤，再分页，避免逐个组织查状态。
    const stamp = at.toISOString();
    const state = sql<AiServiceStatus>`case
 when not exists (select 1 from ${s} where ${s.organizationId}=${o.id}) then 'unopened'
 when not exists (select 1 from ${s} where ${s.organizationId}=${o.id} and ${s.startAt}<=${stamp} and ${s.effectiveEnd}>${stamp}) then 'expired'
 when (select ${e.action} from ${e} where ${e.organizationId}=${o.id} and ${e.action} in ('pause','resume','restart') order by ${e.version} desc limit 1)='pause' then 'paused'
 else 'active' end`;
    const version = sql<number>`coalesce((select max(${e.version}) from ${e} where ${e.organizationId}=${o.id}),0)`;
    const where = and(
      organizationId ? eq(o.id, organizationId) : undefined,
      organizationIds ? inArray(o.id, organizationIds) : undefined,
      keyword ? organizationFilter(keyword) : undefined,
      status ? eq(state, status) : undefined,
    );
    const [size] = await tx.select({ value: count() }).from(o).where(where);
    const orgs = await tx
      .select({ id: o.id, name: o.name, timezone: o.timezone, version, status: state })
      .from(o)
      .where(where)
      .orderBy(o.name, o.id)
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const ids = orgs.map((row) => row.id);
    const contracts = await tx
      .select()
      .from(s)
      .where(inArray(s.organizationId, ids))
      .orderBy(s.startAt, s.createdAt);
    const periods = await tx
      .select({ period: p })
      .from(p)
      .innerJoin(s, eq(p.subscriptionId, s.id))
      .where(
        and(
          inArray(p.organizationId, ids),
          lte(p.startAt, at),
          gt(p.endAt, at),
          gt(s.effectiveEnd, at),
        ),
      );
    const items = orgs.map((org) =>
      projectSubscription(
        org,
        contracts.filter((c) => c.organizationId === org.id),
        periods.find((r) => r.period.organizationId === org.id)?.period,
        at,
      ),
    );
    return { items, total: size?.value ?? 0, page, pageSize };
  }
  async overlaps(tx: Tx, organizationId: string, startAt: Date, endAt: Date, exceptId?: string) {
    const [row] = await tx
      .select({ id: s.id })
      .from(s)
      .where(
        and(
          eq(s.organizationId, organizationId),
          gt(s.effectiveEnd, startAt),
          sql`${s.startAt}<${endAt.toISOString()} and ${s.startAt}<${s.effectiveEnd}`,
          exceptId ? sql`${s.id}<>${exceptId}` : undefined,
        ),
      )
      .limit(1);
    return !!row;
  }
  async latest(tx: Tx, organizationId: string) {
    const [row] = await tx
      .select()
      .from(s)
      .where(eq(s.organizationId, organizationId))
      .orderBy(desc(s.effectiveEnd), desc(s.createdAt))
      .limit(1);
    return row;
  }
  async create(tx: Tx, contract: typeof s.$inferInsert, periods: PeriodWindow[]) {
    const [order] = await tx.insert(s).values(contract).returning();
    if (!order) throw new Error("未生成订阅");
    const rows = await tx
      .insert(p)
      .values(
        periods.map((period) => ({
          ...period,
          organizationId: order.organizationId,
          subscriptionId: order.id,
          anchorDay: order.anchorDay,
          baseTokens: order.monthTokens,
          monthTokens: order.monthTokens,
        })),
      )
      .returning();
    return { order, rows };
  }
  async event(tx: Tx, row: typeof e.$inferInsert) {
    await tx.insert(e).values(row);
  }
}
