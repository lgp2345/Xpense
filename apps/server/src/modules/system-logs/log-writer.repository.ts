import { Inject, Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type { SafeEvent } from "../../common/logging/log-event.js";
import { ServerConfigService } from "../../config/config.service.js";
import type { AppDb } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";
import { systemLogDetails, systemLogs } from "../../db/schema/system-logs.js";

@Injectable()
export class LogWriterRepository {
  constructor(
    @Inject(DB) private readonly db: AppDb,
    private readonly config: ServerConfigService,
  ) {}
  async writeBatch(events: readonly SafeEvent[]) {
    if (!events.length) return;
    const policy = this.config.env.logging;
    await this.db.transaction(async (tx) => {
      await tx
        .insert(systemLogs)
        .values(
          events.map((e) => {
            const end = e.startedAt + e.durationMs;
            const days = e.exceptional
              ? policy.LOG_ERROR_RETENTION_DAYS
              : policy.LOG_RETENTION_DAYS;
            return {
              id: e.spanId,
              spanId: e.spanId,
              parentSpanId: e.parentSpanId,
              traceId: e.traceId,
              requestId: e.requestId,
              category: e.kind,
              level: e.exceptional ? "error" : e.slow || e.outcome === "aborted" ? "warn" : "info",
              status: e.outcome,
              isError: e.exceptional,
              isSlow: e.slow,
              userId: e.userId,
              organizationId: e.organizationId,
              space: e.space,
              method: e.method,
              route: e.route,
              httpStatus: e.statusCode,
              service: e.service,
              model: e.model,
              firstTokenMs: e.firstTokenMs,
              inputTokens: e.inputTokens,
              outputTokens: e.outputTokens,
              startedAt: new Date(e.startedAt),
              endedAt: new Date(end),
              durationMs: e.durationMs,
              expiresAt: new Date(end + days * 86400000),
            };
          }),
        )
        .onConflictDoNothing();
      await tx
        .insert(systemLogDetails)
        .values(
          events.map(({ spanId, request, response, diagnostic, finishReason }) => ({
            logId: spanId,
            payload: { request, response, diagnostic, finishReason },
          })),
        )
        .onConflictDoNothing();
    });
  }
  async removeExpired() {
    await this.db.execute(
      sql`delete from system_logs where id in (select id from system_logs where expires_at <= now() order by expires_at limit 500 for update skip locked)`,
    );
  }
}
