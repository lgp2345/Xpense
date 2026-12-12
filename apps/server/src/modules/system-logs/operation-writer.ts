import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { businessPayload } from "../../common/logging/business-payload.js";
import { requestContext, withoutSqlLogging } from "../../common/request-context/request-context.js";
import { ServerConfigService } from "../../config/config.service.js";
import type { AppDb, AppDbTransaction } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";
import { type OperationChanges, operationLogs } from "../../db/schema/operation-logs.js";
import { LogQueue } from "./log-queue.js";

type Row = typeof operationLogs.$inferInsert;
type Input = Pick<
  Row,
  | "action"
  | "targetType"
  | "result"
  | "actorUserId"
  | "organizationId"
  | "space"
  | "targetId"
  | "requestId"
> &
  OperationChanges;

// 只允许业务状态、标识和精确金额。未知字段、自由文本及无效值不进入平台快照。
const allowed = {
  amountMinor: z.union([z.string().regex(/^-?\d+$/), z.int()]),
  currency: z.string().regex(/^[A-Z]{3}$/),
  status: z.string().regex(/^[a-z_]{1,40}$/),
  contractId: z.uuid(),
  roleIds: z.array(z.uuid()),
  ownerUserIds: z.array(z.uuid()),
  ownerId: z.uuid(),
  permissionKeys: z.array(z.string().regex(/^[a-zA-Z0-9_.:-]{1,120}$/)),
};
function changes(input: Input, redact: boolean) {
  const result: OperationChanges = {};
  if (input.result === "failed") return result;
  if (redact === false) {
    const before = businessPayload(input.before) as OperationChanges["before"];
    const after = businessPayload(input.after) as OperationChanges["after"];
    for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])) {
      if (!isDeepStrictEqual(before?.[key], after?.[key])) continue;
      if (before) delete before[key];
      if (after) delete after[key];
    }
    if (before && Object.keys(before).length) result.before = before;
    if (after && Object.keys(after).length) result.after = after;
    return result;
  }
  for (const [key, schema] of Object.entries(allowed)) {
    const before = schema.safeParse(input.before?.[key]),
      after = schema.safeParse(input.after?.[key]);
    if (JSON.stringify(before.data) === JSON.stringify(after.data)) continue;
    if (before.success) {
      result.before ??= {};
      result.before[key] = before.data;
    }
    if (after.success) {
      result.after ??= {};
      result.after[key] = after.data;
    }
  }
  return result;
}
@Injectable()
export class OperationWriter implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private cleaning?: Promise<void>;
  onModuleInit() {
    this.timer = setInterval(() => {
      if (this.cleaning) return;
      this.cleaning = withoutSqlLogging(async () => {
        // 锁住本批记录并跳过其他实例已锁定的行，避免重复竞争。
        await this.db.execute(
          sql`delete from operation_logs where id in (select id from operation_logs where expires_at <= now() order by expires_at limit 500 for update skip locked)`,
        );
      })
        .catch(() => this.warn(0))
        .finally(() => {
          this.cleaning = undefined;
        });
    }, 60000);
    this.timer.unref();
  }
  private queue?: LogQueue<{ exceptional: boolean; row: Row }>;
  private dropped = 0;
  private nextWarning = 0;
  constructor(
    @Inject(DB) private readonly db: AppDb,
    private readonly config: ServerConfigService,
  ) {}
  private row(input: Input): Row {
    const span = requestContext.currentSpan(),
      now = Date.now();
    return {
      id: randomUUID(),
      traceId: span?.traceId ?? null,
      requestId: span?.requestId ?? input.requestId ?? null,
      actorUserId: input.actorUserId ?? null,
      organizationId: input.organizationId ?? null,
      space: input.space ?? null,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      result: input.result,
      changes: changes(input, this.config.env.logging.LOG_REDACTION_ENABLED),
      createdAt: new Date(now),
      expiresAt: new Date(now + this.config.env.logging.LOG_OPERATION_RETENTION_DAYS * 86400000),
    };
  }
  async appendRequired(tx: AppDbTransaction, input: Input & { result: "succeeded" }) {
    await withoutSqlLogging(async () => {
      await tx.insert(operationLogs).values(this.row(input));
    });
  }
  enqueueOutcome(input: Input) {
    this.queue ??= new LogQueue(
      this.config.env.logging,
      (batch) =>
        withoutSqlLogging(async () => {
          await this.db
            .insert(operationLogs)
            .values(batch.map((item) => item.row))
            .onConflictDoNothing({ target: operationLogs.id });
        }),
      this.warn,
    );
    this.queue.push({ exceptional: input.result === "failed", row: this.row(input) });
  }
  private warn = (count: number) => {
    this.dropped += count;
    if (Date.now() < this.nextWarning) return;
    this.nextWarning = Date.now() + 60000;
    process.stderr.write(
      JSON.stringify({ event: "logging.degraded", source: "operation", dropped: this.dropped }) +
        "\n",
    );
  };
  async onModuleDestroy() {
    clearInterval(this.timer);
    await Promise.all([this.cleaning, this.queue?.close()]);
  }
}
