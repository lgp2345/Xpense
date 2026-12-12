import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { expect, it } from "vitest";
import { organizations, users } from "../../db/schema/identity.js";
import { operationLogs } from "../../db/schema/operation-logs.js";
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

it.skipIf(!url)("技术日志和操作日志按名称或编号筛选，并返回所属组织", async () => {
  const client = postgres(url as string),
    db = drizzle({ client }),
    repo = new LogsRepository(db);
  const traceId = randomUUID(),
    userId = randomUUID(),
    organizationId = randomUUID(),
    name = `华南-${organizationId}`;
  const now = new Date(),
    expiresAt = new Date(Date.now() + 60000);
  try {
    await db.insert(users).values({ id: userId, username: "Alice", passwordHash: "unused" });
    await db.insert(organizations).values({ id: organizationId, name, createdByUserId: userId });
    await db.insert(systemLogs).values({
      id: traceId,
      traceId,
      spanId: traceId,
      category: "sql",
      level: "info",
      status: "completed",
      isError: false,
      isSlow: false,
      startedAt: now,
      endedAt: now,
      durationMs: 0,
      expiresAt,
      userId,
      organizationId,
    });
    await db.insert(operationLogs).values({
      id: traceId,
      traceId,
      actorUserId: userId,
      organizationId,
      action: "test",
      targetType: "test",
      changes: {},
      result: "succeeded",
      createdAt: now,
      expiresAt,
    });
    for (const list of [repo.list.bind(repo), repo.operations.bind(repo)]) {
      const q = { traceId, page: 1, pageSize: 20 };
      for (const filters of [
        { userKeyword: "ali", organizationKeyword: "华南" },
        { userKeyword: userId, organizationKeyword: organizationId },
        { organizationId },
      ]) {
        expect(await list({ ...q, ...filters })).toMatchObject({
          total: 1,
          items: [{ organizationName: name }],
        });
      }
      expect((await list({ ...q, userKeyword: "%" })).total).toBe(0);
      expect((await list({ ...q, organizationKeyword: "其他" })).total).toBe(0);
    }
  } finally {
    await db.delete(operationLogs).where(eq(operationLogs.id, traceId));
    await db.delete(systemLogs).where(eq(systemLogs.id, traceId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
    await db.delete(users).where(eq(users.id, userId));
    await client.end();
  }
});
