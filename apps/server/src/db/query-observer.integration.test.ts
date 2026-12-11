import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { expect, it } from "vitest";
import type { SafeEvent } from "../common/logging/log-event.js";
import { requestContext, withoutSqlLogging } from "../common/request-context/request-context.js";
import { parseLoggingConfig } from "../config/logging-config.js";
import { observeQueries } from "./query-observer.js";

const url = process.env.SYSTEM_LOG_TEST_DATABASE_URL;
it.skipIf(!url)("真实驱动保留惰性、并发父节点、事务失败和取消，内部查询不递归", async () => {
  const client = postgres(url as string),
    db = drizzle({ client }),
    events: SafeEvent[] = [];
  const stop = observeQueries(parseLoggingConfig({ LOG_SQL_ALL: "true" }, "api"), (e) =>
    events.push(e),
  );
  try {
    await Promise.all(
      ["a", "b"].map((id) =>
        requestContext.run(id, async (parent) => {
          const lazy = client`select pg_sleep(0.02), ${"private"}::text`;
          expect(events.some((e) => e.traceId === parent.traceId)).toBe(false);
          await lazy;
          expect(events.find((e) => e.traceId === parent.traceId)).toMatchObject({
            parentSpanId: parent.spanId,
            requestId: id,
            durationMs: expect.any(Number),
          });
        }),
      ),
    );
    expect(events).toHaveLength(2);
    expect(events.every((e) => e.durationMs >= 18)).toBe(true);
    await requestContext.run("tx", async () => {
      await expect(
        db.transaction(async (tx) => {
          await tx.execute(sql.raw("select 1 / 0"));
        }),
      ).rejects.toThrow();
      await expect(
        client.begin(async (tx) => {
          await tx.unsafe("set local statement_timeout = 25");
          await tx.unsafe("select pg_sleep(1)");
        }),
      ).rejects.toMatchObject({ code: "57014" });
      const count = events.length;
      await withoutSqlLogging(async () => {
        await db.execute(sql.raw("select 1"));
      });
      expect(events).toHaveLength(count);
    });
    expect(events.filter((e) => e.outcome === "failed")).toHaveLength(1);
    expect(events.filter((e) => e.outcome === "aborted")).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain("private");
  } finally {
    stop();
    await client.end();
  }
});
