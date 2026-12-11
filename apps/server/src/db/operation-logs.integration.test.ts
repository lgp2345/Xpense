import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { expect, it } from "vitest";
import { sanitizeEvent } from "../common/logging/sanitize-event.js";
import { parseLoggingConfig } from "../config/logging-config.js";
import { LogWriterRepository } from "../modules/system-logs/log-writer.repository.js";
import { LogsRepository } from "../modules/system-logs/logs.repository.js";
import { OperationWriter } from "../modules/system-logs/operation-writer.js";
import { operationLogs } from "./schema/operation-logs.js";
import { systemLogs } from "./schema/system-logs.js";
import { auditLogs } from "./schema.js";

const url = process.env.OPERATION_LOG_TEST_DATABASE_URL;
it.skipIf(!url)("平台写入失败回滚同事务组织记录，回滚后失败事件单独可查", async () => {
  const client = postgres(url as string),
    db = drizzle({ client });
  const writer = new OperationWriter(db, {
    env: { logging: parseLoggingConfig({}, "api") },
  } as never);
  const targetId = randomUUID(),
    input = { targetId, targetType: "role", action: "role.created", result: "succeeded" as const };
  try {
    await expect(
      db.transaction(async (tx) => {
        await tx.insert(auditLogs).values(input);
        await writer.appendRequired(tx, { ...input, actorUserId: "invalid-uuid" });
      }),
    ).rejects.toThrow(/operation_logs/);
    writer.enqueueOutcome({ ...input, result: "failed" });
    await writer.onModuleDestroy();
    expect(await db.select().from(auditLogs).where(eq(auditLogs.targetId, targetId))).toEqual([]);
    expect(
      await db.select().from(operationLogs).where(eq(operationLogs.targetId, targetId)),
    ).toEqual([expect.objectContaining({ result: "failed" })]);
  } finally {
    await db.delete(operationLogs).where(eq(operationLogs.targetId, targetId));
    await client.end();
  }
});

it.skipIf(!url)("第8、31、366天分别过滤普通、异常和操作记录，组织审计继续可读", async () => {
  const client = postgres(url as string),
    db = drizzle({ client }),
    repo = new LogsRepository(db);
  const ids = [8, 31, 366].map(() => randomUUID());
  const day = 86400000,
    now = Date.now();
  try {
    for (const [index, id] of ids.entries()) {
      const age = [8, 31, 366].at(index) ?? 366,
        createdAt = new Date(now - age * day),
        traceId = id;
      const event = {
        traceId,
        requestId: null,
        parentSpanId: null,
        kind: "request" as const,
        startedAt: +createdAt,
        durationMs: 0,
        slow: false,
      };
      const policy = parseLoggingConfig({}, "api");
      await new LogWriterRepository(db, { env: { logging: policy } } as never).writeBatch(
        [false, true].map((exceptional) =>
          sanitizeEvent(
            {
              ...event,
              spanId: randomUUID(),
              exceptional,
              outcome: exceptional ? "failed" : "completed",
            },
            policy,
          ),
        ),
      );
      const meta = {
        action: "role.created",
        targetType: "role",
        targetId: id,
        result: "succeeded" as const,
      };
      await db.insert(auditLogs).values(meta);
      await db.insert(operationLogs).values({
        ...meta,
        id,
        traceId,
        createdAt,
        expiresAt: new Date(+createdAt + 365 * day),
        changes: { after: { status: "active" } },
      });
      const q = { page: 1, pageSize: 20, traceId };
      expect((await repo.list(q)).total).toBe(age === 8 ? 1 : 0);
      const page = await repo.operations(q);
      expect(page.total).toBe(age < 365 ? 1 : 0);
      if (page.items.length) expect(page.items[0]).not.toHaveProperty("changes");
      const detail = await repo.operation(id);
      if (age < 365) expect(detail?.changes).toEqual({ after: { status: "active" } });
      else expect(detail).toBeNull();
      expect(await db.select().from(auditLogs).where(eq(auditLogs.targetId, id))).toHaveLength(1);
    }
  } finally {
    try {
      for (const id of ids) {
        await db.delete(systemLogs).where(eq(systemLogs.traceId, id));
        await db.delete(operationLogs).where(eq(operationLogs.id, id));
        await db.delete(auditLogs).where(eq(auditLogs.targetId, id));
      }
    } finally {
      await client.end();
    }
  }
});
