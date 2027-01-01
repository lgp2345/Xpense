import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { PaymentService } from "./payment.service.js";
import {
  billingServices,
  billingTestUrl,
  open,
  platform,
  setupBilling,
} from "./subscription.test-fixture.js";

afterEach(() => vi.useRealTimers());
it.skipIf(!billingTestUrl)("串行校验退款、重复请求、审计回滚及续费冲突", async () => {
  if (!billingTestUrl) throw Error();
  await withRentalPostgres(billingTestUrl, async (pg) => {
    await pg.applyMigrations();
    await setupBilling(pg.db);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-02-14T09:00:00Z"));
    const { txs, orders, payments, commands, audit, subscriptions } = billingServices(pg.db);
    const service = new PaymentService(txs, orders, payments, commands, audit);
    const other = billingServices((await pg.connect()).db);
    const second = new PaymentService(
      other.txs,
      other.orders,
      other.payments,
      other.commands,
      other.audit,
    );
    const order = await subscriptions.purchase(platform, {
      ...open,
      startLocalDate: "2026-01-01",
      paidOn: "2026-01-01",
    });
    const dto = {
      organizationId: open.organizationId,
      subscriptionId: order.orderId,
      requestId: randomUUID(),
      expectedVersion: 1,
      amountFen: "12000",
      reason: "线下退费",
      businessDate: "2026-02-02",
      serviceEnd: "2026-02-28",
      kind: "refund",
    } as const;
    await expect(service.record({ ...platform, isSuperAdmin: false }, dto)).rejects.toMatchObject({
      status: 403,
    });
    vi.spyOn(audit, "appendRequired").mockRejectedValueOnce(Error("审计失败"));
    await expect(service.record(platform, dto)).rejects.toThrow("审计失败");
    const concurrent = await Promise.allSettled([
      service.record(platform, dto),
      second.record(platform, { ...dto, requestId: randomUUID() }),
    ]);
    expect(concurrent.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const current = async () => (await service.list(platform, { page: 1, pageSize: 20 })).items[0];
    const result = await current();
    expect(result?.refundableFen).toBe("15000");
    const fix = {
      ...dto,
      kind: "correct-refund",
      originalEventId: String(result?.history[1]?.id),
      expectedVersion: 2,
      requestId: randomUUID(),
      amountFen: "10000",
    } as const;
    const fixed = await service.record(platform, fix);
    expect(await second.record(platform, fix)).toEqual(fixed);
    expect((await current())?.refundableFen).toBe("17000");
    expect((await current())?.history).toHaveLength(3);
    const state = await ordersRead();
    async function ordersRead() {
      return txs.run((tx) => orders.read(tx, open.organizationId, new Date()));
    }
    expect(state.nextStart).toBe("2026-03-01");
    await subscriptions.purchase(platform, {
      ...open,
      requestId: randomUUID(),
      expectedVersion: state.version,
      mode: "renew",
      startLocalDate: state.nextStart,
      paidOn: "2026-02-14",
    });
    await expect(
      service.record(platform, {
        ...fix,
        requestId: randomUUID(),
        expectedVersion: 3,
        serviceEnd: "2026-03-02",
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect((await ordersRead()).version).toBe(state.version + 1);
  });
});
