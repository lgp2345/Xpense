import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { aiQuotaChanges } from "../../db/schema/ai-quota.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { quotaFixture } from "./quota.test-fixture.js";
import { QuotaBatchService } from "./quota-batch.service.js";
import { billingTestUrl, platform } from "./subscription.test-fixture.js";

afterEach(() => {
  vi.useRealTimers();
});
it.skipIf(!billingTestUrl)(
  "预览后平台降低某人上限，确认只改符合条件的成员",
  async () => {
    if (!billingTestUrl) throw Error("缺少隔离测试库");
    await withRentalPostgres(billingTestUrl, async (pg) => {
      await pg.applyMigrations();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2027-03-16T10:00:00Z"));
      const {
        auth,
        organizationId,
        quotas,
        txs,
        periodId,
        orders,
        commands,
        repo,
        access,
        audit,
        subjects,
        second,
        third,
      } = await quotaFixture(pg.db);
      const service = new QuotaBatchService(txs, orders, repo, commands, access, audit);
      await quotas.platformChange(platform, {
        organizationId,
        userId: auth.userId,
        requestId: randomUUID(),
        expectedVersion: 1,
        limit: "300000",
      });
      await quotas.update(auth, {
        userId: second,
        periodId,
        requestId: randomUUID(),
        expectedVersion: 0,
        duration: "temporary",
        limit: "600000",
        keepTemporary: true,
      });
      const selection = {
        userIds: [...subjects, second],
        limit: "500000",
        duration: "longTerm" as const,
        keepTemporary: true,
      };
      await expect(
        service.preview(auth, { ...selection, userIds: [randomUUID()] }),
      ).rejects.toMatchObject({ status: 404 });
      const preview = await service.preview(auth, selection);
      expect(preview.items).toHaveLength(3);
      const command = { previewId: preview.previewId, requestId: randomUUID() };
      await quotas.platformChange(platform, {
        organizationId,
        userId: third,
        requestId: randomUUID(),
        expectedVersion: 2,
        limit: "100000",
      });
      const before = await pg.db.select().from(aiQuotaChanges);
      vi.spyOn(audit, "appendRequired").mockRejectedValueOnce(Error("审计失败"));
      await expect(service.apply(auth, command)).rejects.toThrow("审计失败");
      expect(await pg.db.select().from(aiQuotaChanges)).toEqual(before);
      const done = await service.apply(auth, command);
      const replay = await service.apply(auth, command);
      expect([preview.allowed, done.updated, done.skipped, replay.batchId]).toEqual([
        2,
        1,
        2,
        done.batchId,
      ]);
      await expect(service.apply({ ...auth, isSuperAdmin: false }, command)).rejects.toMatchObject({
        status: 403,
      });
      await expect(
        service.apply(auth, { ...command, requestId: randomUUID() }),
      ).rejects.toMatchObject({ status: 409 });
      const after = await txs.run((tx) => quotas.get(tx, organizationId, second, periodId));
      expect(after).toMatchObject({ effective: "600000", longTerm: "500000" });
      expect(await pg.db.select().from(aiQuotaChanges)).toHaveLength(before.length + 1);
    });
  },
  30000,
);
