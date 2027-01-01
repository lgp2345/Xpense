import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";
import { aiModelCalls, aiUsageDays, aiUsageRuns } from "./schema.js";

const url = rentalTestDatabaseUrl({ ...process.env, DATABASE_URL: undefined });
it.skipIf(!url)(
  "空组织汇总唯一、调用不重复、未知成本不能填零",
  async () => {
    if (!url) throw Error();
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations();
      const run = {
        id: randomUUID(),
        userId: randomUUID(),
        conversationId: randomUUID(),
        scope: "personal" as const,
        localDate: "2026-12-30",
        acceptedAt: new Date(),
      };
      await pg.db.insert(aiUsageRuns).values(run);
      await expect(
        pg.db
          .insert(aiUsageRuns)
          .values({ ...run, id: randomUUID(), organizationId: randomUUID() }),
      ).rejects.toThrow();
      const call = {
        replyId: run.id,
        round: 1,
        model: "model",
        provider: "test",
        calledAt: new Date(),
      };
      await expect(pg.db.insert(aiModelCalls).values({ ...call, cost: "0" })).rejects.toThrow();
      const result = await Promise.allSettled(
        [1, 2].map(() => pg.db.insert(aiModelCalls).values(call)),
      );
      expect(result.filter((x) => x.status === "fulfilled")).toHaveLength(1);
      const day = {
        userId: run.userId,
        scope: run.scope,
        localDate: run.localDate,
        calls: 1,
        messages: 1,
        tokens: 0n,
      };
      await pg.db.insert(aiUsageDays).values(day);
      await expect(pg.db.insert(aiUsageDays).values(day)).rejects.toThrow();
    });
  },
  30000,
);
