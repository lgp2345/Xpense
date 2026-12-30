import { eq, sql } from "drizzle-orm";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import { aiModelCalls as c, aiUsageRuns as r } from "../../db/schema/ai-usage.js";
import {
  aiUsageDays as d,
  aiModelCostDays as m,
  aiConversationUsage as v,
} from "../../db/schema/ai-usage-summary.js";
import { localDateAt } from "./period.rules.js";
export type Call = typeof c.$inferSelect;

async function costGroup(tx: Tx, organizationId: string | null, row: Call, sign: 1 | -1) {
  const { provider, model, status, priceVersionId, cost } = row;
  const beijingDate = localDateAt(row.calledAt, "Asia/Shanghai");
  await tx
    .insert(m)
    .values({
      organizationId,
      provider,
      model,
      status,
      priceVersionId,
      beijingDate,
      calls: sign,
      tokens: (row.tokens ?? 0n) * BigInt(sign),
      cost: cost && sign === -1 ? "-" + cost : cost,
    })
    .onConflictDoUpdate({
      target: [m.organizationId, m.beijingDate, m.provider, m.model, m.priceVersionId, m.status],
      set: {
        tokens: sql`${m.tokens}+excluded.tokens`,
        calls: sql`${m.calls}+excluded.calls`,
        cost: sql`${m.cost}+excluded.cost`,
      },
    });
}

/** 调用已锁定。旧分组先冲销，再记入新分组，永久汇总与原始调用同时提交。 */
export async function applyAssessment(tx: Tx, old: Call, next: Call) {
  const [run] = await tx.select().from(r).where(eq(r.id, old.replyId)).for("update");
  if (!run) throw Error("缺少回复凭据");
  const { organizationId, userId, periodId, localDate, scope, conversationId, acceptedAt } = run;
  const first = old.summaryVersion < 0;
  const values = {
    organizationId,
    userId,
    periodId,
    scope,
    messages: run.counted ? 0 : 1,
    calls: first ? 1 : 0,
    tokens: (next.tokens ?? 0n) - (old.tokens ?? 0n),
  };
  if (!run.counted) await tx.update(r).set({ counted: true }).where(eq(r.id, run.id));
  const totals = (t: typeof d | typeof v) => ({
    messages: sql`${t.messages}+excluded.messages`,
    calls: sql`${t.calls}+excluded.calls`,
    tokens: sql`${t.tokens}+excluded.tokens`,
  });
  await tx
    .insert(d)
    .values({ ...values, localDate })
    .onConflictDoUpdate({
      target: [d.organizationId, d.userId, d.periodId, d.localDate, d.scope],
      set: totals(d),
    });
  await tx
    .insert(v)
    .values({ ...values, conversationId, lastUsedAt: acceptedAt })
    .onConflictDoUpdate({
      target: [v.organizationId, v.userId, v.periodId, v.conversationId],
      set: { ...totals(v), lastUsedAt: sql`greatest(${v.lastUsedAt},excluded.last_used_at)` },
    });
  if (!first) await costGroup(tx, organizationId, old, -1);
  await costGroup(tx, organizationId, next, 1);
  await tx
    .update(c)
    .set({ ...next, version: old.version + 1, summaryVersion: old.version + 1 })
    .where(eq(c.id, old.id));
}
