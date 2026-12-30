/// <reference lib="esnext.temporal" />
import { Injectable } from "@nestjs/common";
import { and, eq, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import {
  aiCostActions as a,
  aiPurgeBatches,
  aiRetentionSettings as s,
} from "../../db/schema/ai-cost-action.js";
import { aiModelCalls as c } from "../../db/schema/ai-usage.js";
import { AuditService } from "../audit/audit.service.js";
import { CommandRepository, requirePlatform, requireVersion } from "./command.repository.js";
import type { AiVersionedCommandDto } from "./dto/ai-command.dto.js";

@Injectable()
export class RetentionService {
  constructor(
    private readonly db: DatabaseTransactionService,
    private readonly commands: CommandRepository,
    private readonly audit: AuditService,
  ) {}
  private async settings(tx: Tx) {
    await tx.insert(s).values({ id: 1, version: 0 }).onConflictDoNothing();
    const [row] = await tx
      .select({ months: s.months, version: s.version })
      .from(s)
      .where(eq(s.id, 1))
      .for("update");
    if (!row) throw Error("无法读取保留期限");
    return row;
  }
  detail(auth: SessionAuthContext) {
    requirePlatform(auth);
    return this.db.run((tx) => this.settings(tx));
  }
  update(auth: SessionAuthContext, dto: AiVersionedCommandDto & { months: number }) {
    requirePlatform(auth);
    return this.db.run((tx) =>
      this.commands.execute(tx, auth.userId, null, "retention.update", dto, async () => {
        const current = await this.settings(tx);
        requireVersion(current.version, dto.expectedVersion);
        const result = { version: current.version + 1, months: dto.months };
        await tx.update(s).set(result).where(eq(s.id, 1));
        await this.audit.appendRequired(
          {
            action: "ai.retention.update",
            actorUserId: auth.userId,
            targetType: "ai_retention_settings",
            requestId: dto.requestId,
            result: "succeeded",
          },
          tx,
        );
        return result;
      }),
    );
  }
  purgeDue(now: Date, batchSize: number) {
    return this.db.run(async (tx) => {
      const { months } = await this.settings(tx);
      const cutoff = new Date(
        Temporal.Instant.fromEpochMilliseconds(now.getTime())
          .toZonedDateTimeISO("Asia/Shanghai")
          .subtract({ months }).epochMilliseconds,
      );
      const rows = await tx
        .select({ id: c.id })
        .from(c)
        .where(
          and(
            lt(c.calledAt, cutoff),
            isNotNull(c.endedAt),
            eq(c.version, c.summaryVersion),
            or(
              inArray(c.status, ["calculated", "estimated"]),
              and(
                eq(c.status, "unavailable"),
                sql`exists (select 1 from ${a} where ${a.callId}=${c.id} and ${a.action}='close' and length(trim(${a.reason}))>0)`,
              ),
            ),
          ),
        )
        .orderBy(c.calledAt, c.id)
        .limit(batchSize)
        .for("update", { skipLocked: true });
      if (!rows.length) return { removed: 0, cutoff };
      const ids = rows.map((r) => r.id);
      // 读取本批涉及的成本分组并保持行锁，清理前后核对永久数据。
      const snapshot = async () =>
        tx.execute(sql`select d.* from ai_model_cost_days d where exists(
 select 1 from ai_model_calls mc join ai_usage_runs r on r.id=mc.reply_id
 where mc.id in (${sql.join(
   ids.map((id) => sql`${id}::uuid`),
   sql`,`,
 )})
 and d.organization_id is not distinct from r.organization_id
 and d.provider=mc.provider and d.model=mc.model and d.status=mc.status
 and d.price_version_id is not distinct from mc.price_version_id and d.beijing_date=to_char(mc.called_at at time zone 'Asia/Shanghai','YYYY-MM-DD')
) order by d.beijing_date,d.model,d.provider,d.status for share`);
      const groups = (await snapshot()) as Record<string, unknown>[];
      if (!groups.length) throw Error("调用缺少永久汇总");
      const deleted = await tx.delete(c).where(inArray(c.id, ids)).returning({ id: c.id });
      if (deleted.length !== ids.length) throw Error("清理笔数不一致");
      for (const g of groups) {
        const result = await tx.execute(
          sql`select 1 from ai_model_cost_days where organization_id is not distinct from ${g.organization_id}::uuid and beijing_date=${g.beijing_date} and provider=${g.provider} and model=${g.model} and price_version_id is not distinct from ${g.price_version_id}::uuid and status=${g.status} and tokens=${g.tokens} and calls=${g.calls} and cost is not distinct from ${g.cost}::numeric`,
        );
        if (!result.length) throw Error("清理后汇总不一致");
      }
      const summary = { months, removed: deleted.length, cutoff };
      await tx.insert(aiPurgeBatches).values(summary);
      return summary;
    });
  }
}
