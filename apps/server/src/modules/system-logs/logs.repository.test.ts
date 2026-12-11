import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { expect, it } from "vitest";
import { systemLogs } from "../../db/schema/system-logs.js";
import { LogsRepository } from "./logs.repository.js";

const url = process.env.SYSTEM_LOG_TEST_DATABASE_URL;
it.skipIf(!url)("同刻分页稳定，时间上界和过期节点均排除，异常视图复用同一条记录", async () => {
  const client = postgres(url as string),
    db = drizzle({ client }),
    repo = new LogsRepository(db),
    traceId = randomUUID();
  const now = Date.now(),
    ids = [randomUUID(), randomUUID(), randomUUID()].sort();
  try {
    await db.insert(systemLogs).values(
      ids.map((id, i) => ({
        id,
        spanId: id,
        traceId,
        category: "request",
        level: "error",
        status: "failed",
        isError: true,
        isSlow: false,
        startedAt: new Date(now),
        endedAt: new Date(now),
        durationMs: 0,
        expiresAt: new Date(now + (i === 2 ? -60000 : 60000)),
      })),
    );
    const q = { traceId, page: 1, pageSize: 1 };
    expect(
      (await repo.list({ ...q, category: "error", from: new Date(now).toISOString() })).items[0]
        ?.id,
    ).toBe(ids[1]);
    expect((await repo.list({ ...q, page: 2 })).items[0]?.id).toBe(ids[0]);
    expect((await repo.list({ ...q, to: new Date(now).toISOString() })).total).toBe(0);
    expect(await repo.trace(traceId)).toHaveLength(2);
    expect(await repo.detail(ids[2] as string)).toBeNull();
  } finally {
    await db.delete(systemLogs).where(eq(systemLogs.traceId, traceId));
    await client.end();
  }
});
