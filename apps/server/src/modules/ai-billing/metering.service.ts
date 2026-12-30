import { ConflictException, Injectable } from "@nestjs/common";
import type { ChatSend } from "@xpense/shared";
import { eq } from "drizzle-orm";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import { aiCallKeys, aiUsageRuns, aiModelCalls as c } from "../../db/schema/ai-usage.js";
import type { UsageEvidence } from "../ai-chat/model-usage.js";
import { assessUsage, decimal8 } from "./cost.rules.js";
import { EntitlementService } from "./entitlement.service.js";
import { PriceService } from "./price.service.js";
import { applyAssessment, type Call } from "./usage.repository.js";

export function assessed(row: Call, e: UsageEvidence) {
  const a = assessUsage(e, row.rates);
  return {
    ...row,
    input: e.input,
    output: e.output,
    cacheHit: e.cacheHit,
    tokens: e.total,
    status: a.state,
    cost: a.cost8 === null ? null : decimal8(a.cost8),
    reason: a.reason,
  };
}
@Injectable()
export class MeteringService {
  constructor(
    private readonly db: DatabaseTransactionService,
    private readonly prices: PriceService,
    private readonly entitlement: EntitlementService,
  ) {}
  async bindRun(tx: Tx, auth: SessionAuthContext, input: ChatSend, id: string) {
    const { organizationId, periodId, localDate, acceptedAt } = await this.entitlement.admit(
      tx,
      auth,
      input.space,
    );
    await tx.insert(aiUsageRuns).values({
      id,
      organizationId,
      periodId,
      localDate,
      acceptedAt,
      userId: auth.userId,
      conversationId: input.conversationId,
      scope: input.space,
    });
  }
  begin(
    key: { replyId: string; round: number; attempt: number },
    model: { provider: string; model: string },
    calledAt: Date,
  ) {
    return this.db.run(async (tx) => {
      const [claim] = await tx.insert(aiCallKeys).values(key).onConflictDoNothing().returning();
      if (!claim) throw new ConflictException("重复模型调用");
      const price = await this.prices.match(tx, model, calledAt);
      const [row] = await tx
        .insert(c)
        .values({ ...key, ...model, ...price, calledAt })
        .returning();
      if (!row) throw Error("模型调用登记失败");
      return row.id;
    });
  }
  settle(id: string, e: UsageEvidence | null, outcome: string) {
    return this.db.run(async (tx) => {
      const [row] = await tx.select().from(c).where(eq(c.id, id)).for("update");
      if (!row || row.status === "unavailable") return;
      if (
        row.endedAt &&
        (!e || row.status !== "pending" || (row.tokens !== null && row.tokens !== e.total))
      )
        return;
      const next = e && (e.total !== null || row.tokens === null) ? assessed(row, e) : { ...row };
      if (outcome !== "running" && !next.endedAt) {
        next.endedAt = new Date();
        next.outcome = outcome;
      }
      if (!next.reason && next.tokens === null) next.reason = "missing";
      if (
        row.summaryVersion >= 0 &&
        row.tokens === next.tokens &&
        row.input === next.input &&
        row.output === next.output &&
        row.cacheHit === next.cacheHit &&
        row.endedAt === next.endedAt
      )
        return;
      await applyAssessment(tx, row, next);
    });
  }
}
