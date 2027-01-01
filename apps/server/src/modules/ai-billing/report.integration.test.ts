import { expect, it } from "vitest";
import { aiModelCostDays } from "../../db/schema/ai-usage-summary.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { ReportRepository } from "./report.repository.js";
import { ReportService } from "./report.service.js";
import {
  billingServices,
  billingTestUrl,
  open,
  platform,
  setupBilling,
} from "./subscription.test-fixture.js";

it.skipIf(!billingTestUrl)("分别汇总自用和组织，保留明细清理后的收入和未知成本笔数", async () => {
  if (!billingTestUrl) throw Error();
  await withRentalPostgres(billingTestUrl, async (pg) => {
    await pg.applyMigrations();
    await setupBilling(pg.db);
    const { subscriptions, txs } = billingServices(pg.db);
    await subscriptions.purchase(platform, {
      ...open,
      startLocalDate: "2026-01-01",
      paidOn: "2026-01-01",
      paidFen: "10000",
    });
    const base = {
      provider: "test",
      model: "test",
      beijingDate: "2026-01-03",
      calls: 1,
      tokens: 1n,
      organizationId: open.organizationId,
    };
    await pg.db.insert(aiModelCostDays).values([
      { ...base, status: "calculated", cost: "12" },
      { ...base, status: "estimated", cost: "3" },
      { ...base, status: "pending" },
      { ...base, status: "unavailable" },
      { ...base, organizationId: null, status: "calculated", cost: "2" },
    ]);
    const service = new ReportService(txs, new ReportRepository());
    expect(await service.overview(platform, {})).toMatchObject({
      margin: "83.00",
      pendingCount: 1,
      unavailableCount: 1,
      platformCost: "2.00",
    });
    expect(await service.overview(platform, { scope: "organization" })).toMatchObject({
      margin: "85.00",
    });
    expect(await service.overview(platform, { scope: "platform" })).toMatchObject({
      margin: "-2.00",
      marginRate: null,
    });
    expect(
      (
        await service.usage(platform, {
          page: 1,
          pageSize: 20,
          organizationId: open.organizationId,
        })
      ).total,
    ).toBe(1);
  });
});
