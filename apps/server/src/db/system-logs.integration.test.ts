import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { expect, it } from "vitest";
import { sanitizeEvent } from "../common/logging/sanitize-event.js";
import { parseLoggingConfig } from "../config/logging-config.js";
import { LogWriterRepository } from "../modules/system-logs/log-writer.repository.js";
import { systemLogDetails, systemLogs } from "./schema/system-logs.js";

const url = process.env.SYSTEM_LOG_TEST_DATABASE_URL;
it.skipIf(!url)("隔离库内重复写入幂等，删除摘要级联清理详情", async () => {
  const client = postgres(url as string);
  const db = drizzle({ client });
  const policy = parseLoggingConfig({}, "api");
  const writer = new LogWriterRepository(db, { env: { logging: policy } } as never);
  const id = randomUUID();
  const event = sanitizeEvent(
    {
      kind: "task",
      spanId: id,
      traceId: randomUUID(),
      parentSpanId: null,
      requestId: null,
      startedAt: Date.now(),
      durationMs: 1,
      exceptional: false,
      slow: false,
      outcome: "completed",
    },
    policy,
  );
  try {
    await writer.writeBatch([event]);
    await writer.writeBatch([event]);
    expect(
      await db.select().from(systemLogs).where(eq(systemLogs.traceId, event.traceId)),
    ).toHaveLength(1);
    expect(
      await db.select().from(systemLogDetails).where(eq(systemLogDetails.logId, id)),
    ).toHaveLength(1);
    await db.delete(systemLogs).where(eq(systemLogs.id, id));
    expect(
      await db.select().from(systemLogDetails).where(eq(systemLogDetails.logId, id)),
    ).toHaveLength(0);
  } finally {
    await client.end();
  }
});

it.skipIf(!url)("详情写入失败整批回滚，过期清理保留同链路异常", async () => {
  const client = postgres(url as string),
    db = drizzle({ client });
  const policy = parseLoggingConfig({}, "api");
  const writer = new LogWriterRepository(db, { env: { logging: policy } } as never);
  const traceId = randomUUID();
  const make = (exceptional: boolean) =>
    sanitizeEvent(
      {
        kind: "task",
        spanId: randomUUID(),
        traceId,
        parentSpanId: null,
        requestId: null,
        startedAt: Date.now() - 8 * 86400000,
        durationMs: 1,
        exceptional,
        slow: false,
        outcome: exceptional ? "failed" : "completed",
      },
      policy,
    );
  const normal = make(false),
    failure = make(true);
  const read = () => db.select().from(systemLogs).where(eq(systemLogs.traceId, traceId));
  try {
    await expect(
      writer.writeBatch([
        normal,
        {
          ...failure,
          diagnostic: { state: "captured", value: "\u0000", truncated: false, originalBytes: 1 },
        },
      ]),
    ).rejects.toThrow();
    expect(await read()).toHaveLength(0);
    await writer.writeBatch([normal, failure]);
    await Promise.all([writer.removeExpired(), writer.removeExpired()]);
    expect((await read()).map((row) => row.id)).toEqual([failure.spanId]);
    expect(
      await db.select().from(systemLogDetails).where(eq(systemLogDetails.logId, normal.spanId)),
    ).toHaveLength(0);
  } finally {
    await db.delete(systemLogs).where(eq(systemLogs.traceId, traceId));
    await client.end();
  }
});
