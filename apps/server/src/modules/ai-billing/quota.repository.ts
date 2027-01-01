import { Injectable, NotFoundException } from "@nestjs/common";
import { and, count, eq, gt, gte, ilike, inArray, isNull, or, sql, sum } from "drizzle-orm";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import {
  aiQuotaChanges,
  aiQuotaBatches as batches,
  aiQuotaRules as rules,
} from "../../db/schema/ai-quota.js";
import { aiPeriods as periods } from "../../db/schema/ai-subscription.js";
import { aiUsageDays as usage } from "../../db/schema/ai-usage-summary.js";
import { organizationMemberships as m, users } from "../../db/schema/identity.js";
import type { OrganizationAdjustment, QuotaQuery } from "./dto/quota.dto.js";
import { type MemberQuota, quotaView } from "./quota.rules.js";

type Member = { userId: string; username: string };
type RowChange = { before: MemberQuota; after: MemberQuota };
export type WriteQuota = {
  organizationId: string;
  actorId: string;
  batchId?: string;
  remark?: string;
  duration: "longTerm" | "temporary" | "cap";
  keepTemporary?: boolean;
};

@Injectable()
export class QuotaRepository {
  async members(tx: Tx, organizationId: string, { userId, page, pageSize, keyword }: QuotaQuery) {
    const where = and(
      eq(m.organizationId, organizationId),
      userId ? eq(m.userId, userId) : undefined,
      keyword ? ilike(users.username, `%${keyword}%`) : undefined,
    );
    const [size] = await tx
      .select({ n: count() })
      .from(m)
      .innerJoin(users, eq(m.userId, users.id))
      .where(where);
    const items = await tx
      .select({ userId: m.userId, username: users.username })
      .from(m)
      .innerJoin(users, eq(m.userId, users.id))
      .where(where)
      .orderBy(users.username, m.userId)
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    return { page, pageSize, total: size?.n ?? 0, items };
  }
  async selected(tx: Tx, organizationId: string, userIds: string[], lock: boolean) {
    const query = tx
      .select({ userId: m.userId, username: users.username })
      .from(m)
      .innerJoin(users, eq(m.userId, users.id))
      .where(and(eq(m.organizationId, organizationId), inArray(m.userId, userIds)))
      .orderBy(m.userId);
    return lock ? query.for("update", { of: m }) : query;
  }
  async snapshots(
    tx: Tx,
    organizationId: string,
    periodId: string,
    members: Member[],
    lock = false,
  ) {
    const [period] = await tx
      .select({ limit: periods.monthTokens })
      .from(periods)
      .where(and(eq(periods.id, periodId), eq(periods.organizationId, organizationId)));
    if (!period) throw new NotFoundException("账期不存在");
    const userIds = members.map((row) => row.userId);
    const where = and(
      eq(rules.organizationId, organizationId),
      inArray(rules.userId, userIds),
      or(isNull(rules.periodId), eq(rules.periodId, periodId)),
    );
    const query = tx.select().from(rules).where(where).orderBy(rules.userId, rules.id);
    const settings = await (lock ? query.for("update") : query);
    const totals = await tx
      .select({ userId: usage.userId, tokens: sum(usage.tokens) })
      .from(usage)
      .where(and(eq(usage.organizationId, organizationId), eq(usage.periodId, periodId)))
      .groupBy(usage.userId);
    const orgUsed = String(totals.reduce((sum, row) => sum + BigInt(row.tokens ?? 0), 0n));
    const spent = new Map(totals.map((row) => [row.userId, row.tokens ?? "0"]));
    return members.map((member) => {
      const current = settings.filter((r) => r.userId === member.userId);
      const platformCap =
        current.find((row) => row.layer === "platform")?.limit?.toString() ?? null;
      const longTerm =
        current
          .find((row) => row.layer === "organization" && row.periodId === null)
          ?.limit?.toString() ?? null;
      const temporary = current.find((row) => row.periodId === periodId)?.limit?.toString() ?? null;
      return quotaView({
        ...member,
        periodId,
        platformCap,
        longTerm,
        temporary,
        version: Math.max(0, ...current.map((row) => row.version)),
        used: spent.get(member.userId) ?? "0",
        orgUsed,
        orgLimit: String(period.limit),
      });
    });
  }
  async self(tx: Tx, organizationId: string, userId: string, periodId: string) {
    const [member] = await tx
      .select({ userId: users.id, username: users.username })
      .from(users)
      .where(eq(users.id, userId));
    if (!member) throw new NotFoundException("用户不存在");
    const [snapshot] = await this.snapshots(tx, organizationId, periodId, [member]);
    if (!snapshot) throw new NotFoundException("账期不存在");
    return snapshot;
  }
  async caps(tx: Tx, organizationId: string, query: QuotaQuery) {
    const page = await this.members(tx, organizationId, query);
    const settings = await tx
      .select({ userId: rules.userId, limit: rules.limit })
      .from(rules)
      .where(
        and(
          eq(rules.organizationId, organizationId),
          eq(rules.layer, "platform"),
          inArray(
            rules.userId,
            page.items.map((m) => m.userId),
          ),
        ),
      );
    return {
      ...page,
      items: page.items.map((member) => ({
        ...member,
        platformCap: settings.find((s) => s.userId === member.userId)?.limit?.toString() ?? null,
      })),
    };
  }
  async save(tx: Tx, input: WriteQuota, rows: RowChange[]) {
    if (!rows.length) return;
    const { organizationId, actorId, duration, batchId, remark } = input;
    const layer = duration === "cap" ? "platform" : "organization";
    const changes = rows.map(({ before, after }) => ({
      organizationId,
      actorId,
      batchId,
      userId: before.userId,
      periodId: before.periodId,
      version: after.version,
      duration,
      layer,
      remark: remark ?? "",
      before,
      after,
    }));
    await tx.insert(aiQuotaChanges).values(changes);
    // 长期与临时规则使用不同的部分唯一索引。一次写入整批，避免按成员往返数据库。
    for (const temporary of [false, true]) {
      if (
        temporary
          ? duration === "cap" || (duration === "longTerm" && input.keepTemporary)
          : duration === "temporary"
      )
        continue;
      const inserts: (typeof rules.$inferInsert)[] = rows.map(({ after }) => {
        const limit =
          duration === "cap" ? after.platformCap : temporary ? after.temporary : after.longTerm;
        return {
          organizationId,
          userId: after.userId,
          layer,
          actorId,
          periodId: temporary ? after.periodId : null,
          limit: limit === null ? null : BigInt(limit),
          version: after.version,
        };
      });
      const target = [rules.organizationId, rules.userId, rules.layer];
      await tx
        .insert(rules)
        .values(inserts)
        .onConflictDoUpdate({
          target: temporary ? [...target, rules.periodId] : target,
          targetWhere: temporary ? sql`period_id is not null` : sql`period_id is null`,
          set: {
            limit: sql`excluded."limit"`,
            version: sql`excluded.version`,
            actorId,
            createdAt: new Date(),
          },
        });
    }
  }
  async adjust(tx: Tx, periodId: string, dto: OrganizationAdjustment) {
    const [period] = await tx
      .select()
      .from(periods)
      .where(and(eq(periods.id, periodId), eq(periods.organizationId, dto.organizationId)));
    if (!period) throw new NotFoundException("账期不存在");
    const where = and(
      eq(periods.subscriptionId, period.subscriptionId),
      dto.timing === "current"
        ? eq(periods.id, periodId)
        : dto.timing === "next"
          ? gt(periods.ordinal, period.ordinal)
          : gte(periods.ordinal, period.ordinal),
    );
    const affected = await tx
      .select({
        id: periods.id,
        monthTokens: periods.monthTokens,
        start: periods.localStart,
        end: periods.localEnd,
      })
      .from(periods)
      .where(where)
      .orderBy(periods.ordinal);
    if (affected.length)
      await tx
        .update(periods)
        .set({ monthTokens: BigInt(dto.monthTokens) })
        .where(where);
    return affected.map((row) => ({ ...row, monthTokens: String(row.monthTokens) }));
  }
  async savePreview(tx: Tx, row: typeof batches.$inferInsert) {
    await tx.insert(batches).values(row);
  }
  async lockPreview(tx: Tx, id: string, organizationId: string, actorId: string) {
    const [row] = await tx
      .select()
      .from(batches)
      .where(
        and(
          eq(batches.id, id),
          eq(batches.organizationId, organizationId),
          eq(batches.actorId, actorId),
        ),
      )
      .for("update");
    return row;
  }
  async finish(tx: Tx, id: string, outcome: unknown) {
    await tx.update(batches).set({ outcome, confirmedAt: new Date() }).where(eq(batches.id, id));
  }
}
