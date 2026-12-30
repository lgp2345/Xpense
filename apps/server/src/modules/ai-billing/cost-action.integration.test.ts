import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { aiCostActions, aiModelCalls, aiUsageDays, aiUsageRuns, users } from "../../db/schema.js";
import { rentalTestDatabaseUrl } from "../../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { normalizeUsage } from "../ai-chat/model-usage.js";
import { CommandRepository } from "./command.repository.js";
import { CostActionService, closeSchema } from "./cost-action.service.js";
import { MeteringService } from "./metering.service.js";
import { PriceService } from "./price.service.js";
import { RetentionService } from "./retention.service.js";

const url = rentalTestDatabaseUrl({ ...process.env, DATABASE_URL: undefined });
it.skipIf(!url)(
  "补价补数不重复增加总量，结案有权限和凭据",
  async () => {
    if (!url) throw Error();
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations();
      const db = new DatabaseTransactionService(pg.db);
      const commands = new CommandRepository();
      const audit = { appendRequired: async () => {} } as never;
      const prices = new PriceService(db, commands, audit);
      const service = new MeteringService(db, prices, {} as never);
      const actions = new CostActionService(db, commands, prices, audit);
      const replyId = randomUUID(),
        userId = randomUUID(),
        auth = {
          userId,
          isSuperAdmin: true,
          sessionId: randomUUID(),
          organizationId: null,
          accessScope: "platform" as const,
          permissions: [],
        };
      await pg.db.insert(users).values({ id: userId, username: "owner", passwordHash: "unused" });
      await pg.db.insert(aiUsageRuns).values({
        id: replyId,
        userId,
        conversationId: randomUUID(),
        scope: "personal",
        localDate: "2025-01-01",
        acceptedAt: new Date(),
      });
      const key = { model: "test", provider: "test" };
      for (const round of [0, 1, 2]) {
        const id = await service.begin({ round, replyId, attempt: 1 }, key, new Date("2025-01-01"));
        await service.settle(id, normalizeUsage({ total_tokens: 12000 }), "completed");
      }
      const [a, b] = await pg.db.select().from(aiModelCalls).orderBy(aiModelCalls.round);
      if (!a || !b) throw Error();
      const dto = {
        requestId: randomUUID(),
        items: [{ id: a.id, version: a.version }],
        reason: "模型服务商无法补发",
      };
      expect(closeSchema.safeParse({ ...dto, reason: " " }).success).toBe(false);
      await expect(actions.close({ ...auth, isSuperAdmin: false }, dto)).rejects.toThrow();
      expect(await actions.close(auth, dto)).toEqual(await actions.close(auth, dto));
      expect(await pg.db.select().from(aiCostActions)).toHaveLength(1);
      await prices.create(auth, {
        ...key,
        requestId: randomUUID(),
        timeZone: "Asia/Shanghai",
        effectiveAt: "2024-01-01T00:00:00Z",
        windows: [],
        rateHit: "1",
        rateMiss: "1",
        rateOutput: "2",
      });
      const recalc = {
        requestId: randomUUID(),
        items: [{ id: b.id, version: b.version, inputTokens: "10000", outputTokens: "2000" }],
        reason: "供应商回执",
      };
      expect(await actions.recalculate(auth, recalc)).toMatchObject({ items: [{ updated: true }] });
      expect(await pg.db.select().from(aiModelCalls).orderBy(aiModelCalls.round)).toMatchObject([
        { status: "unavailable", cost: null },
        { status: "calculated", cost: "0.01400000" },
        { status: "pending" },
      ]);
      expect(await pg.db.select().from(aiUsageDays)).toMatchObject([{ tokens: 36000n, calls: 3 }]);
      const retention = new RetentionService(db, commands, audit);
      const now = new Date("2026-02-01");
      expect(await retention.detail(auth)).toMatchObject({ months: 12, version: 0 });
      expect(await retention.purgeDue(now, 10)).toMatchObject({ removed: 2 });
      await service.settle(a.id, normalizeUsage({ total_tokens: 12000 }), "completed");
      expect(await pg.db.select().from(aiModelCalls)).toMatchObject([{ status: "pending" }]);
      expect(await pg.db.select().from(aiCostActions)).toHaveLength(2);
      expect(await pg.db.select().from(aiUsageDays)).toMatchObject([{ tokens: 36000n, calls: 3 }]);
      await expect(service.begin({ round: 0, replyId, attempt: 1 }, key, now)).rejects.toThrow();
    });
  },
  30000,
);
