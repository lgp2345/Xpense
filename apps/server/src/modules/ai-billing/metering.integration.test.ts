import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { aiConversationUsage, aiModelCostDays, aiUsageDays, aiUsageRuns } from "../../db/schema.js";
import { rentalTestDatabaseUrl } from "../../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { normalizeUsage } from "../ai-chat/model-usage.js";
import { CommandRepository } from "./command.repository.js";
import { MeteringService } from "./metering.service.js";
import { PriceService } from "./price.service.js";

const url = rentalTestDatabaseUrl({ ...process.env, DATABASE_URL: undefined });
it.skipIf(!url)(
  "多轮、未知量、并发补入与重复凭据只影响一次汇总",
  async () => {
    if (!url) throw Error();
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations();
      const db = new DatabaseTransactionService(pg.db);
      const service = new MeteringService(
        db,
        new PriceService(db, new CommandRepository(), {} as never),
        {} as never,
      );
      const replyId = randomUUID();
      await pg.db.insert(aiUsageRuns).values({
        id: replyId,
        userId: randomUUID(),
        conversationId: randomUUID(),
        scope: "personal",
        localDate: "2026-12-30",
        acceptedAt: new Date(),
      });
      const begin = (round: number) =>
        service.begin(
          { replyId, round, attempt: 1 },
          { model: "test", provider: "test" },
          new Date(),
        );
      for (const [round, total_tokens] of [3200, 5800, undefined].entries()) {
        const ref = await begin(round);
        await service.settle(ref, normalizeUsage({ total_tokens }), "completed");
        if (round === 2)
          await Promise.all(
            [1, 2].map(() =>
              service.settle(ref, normalizeUsage({ total_tokens: 1000 }), "completed"),
            ),
          );
      }
      await expect(begin(0)).rejects.toThrow();
      for (const table of [aiUsageDays, aiConversationUsage])
        expect(await pg.db.select().from(table)).toMatchObject([
          { calls: 3, messages: 1, tokens: 10000n },
        ]);
      expect(await pg.db.select().from(aiModelCostDays)).toMatchObject([
        { calls: 3, tokens: 10000n, cost: null },
      ]);
    });
  },
  30000,
);
