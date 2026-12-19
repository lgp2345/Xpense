import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { BillActions, billSchemas } from "./bill-actions.js";
import { BusinessExecutor } from "./business-executor.js";

const input = { contractId: randomUUID(), periodStart: "2026-12-01", extraFees: [] };
function fixture(preview: object) {
  const periods = {
    previewForChat: vi.fn().mockResolvedValue(preview),
    generate: vi.fn().mockResolvedValue({ id: randomUUID() }),
  };
  const bills = new BillActions({} as never, periods as never, {} as never, {} as never);
  return { bills, periods };
}
it("读数缺失提示补录，预览不触发出账", async () => {
  const { bills, periods } = fixture({ canConfirm: false, missingFields: ["水表"] });
  await expect(bills.prepareBill({} as never, "bill.period", input, {} as never)).rejects.toThrow(
    "水表",
  );
  expect(periods.generate).not.toHaveBeenCalled();
});
it("禁止客户端提供金额、请求键和版本", () => {
  for (const key of ["amountMinor", "idempotencyKey", "expectedVersion"]) {
    expect(billSchemas["bill.period"].safeParse({ ...input, [key]: 1 }).success).toBe(false);
  }
});
it("已作废或存在收款的账单禁止再次作废", async () => {
  const reads = { detail: vi.fn().mockResolvedValue({ canVoid: false }) };
  const bills = new BillActions({} as never, {} as never, reads as never, {} as never);
  await expect(
    bills.prepareBill(
      {} as never,
      "bill.void",
      { billId: randomUUID(), reason: "重开" },
      {} as never,
    ),
  ).rejects.toThrow("不可作废");
});
it("变价时阻止原预览，重新确认只生成一张周期账单", async () => {
  const { bills, periods } = fixture({
    version: "v2",
    canConfirm: true,
    amountMinor: 12000,
    currencyCode: "CNY",
    dueDate: "2026-12-15",
  });
  const service = new BusinessExecutor({} as never, bills);
  const auth = {
    accessScope: "organization" as const,
    organizationId: randomUUID(),
    userId: randomUUID(),
    sessionId: randomUUID(),
    permissions: [],
    isSuperAdmin: true,
  };
  const tx = {} as never,
    key = randomUUID();
  const { context } = await service.prepare(auth, "bill.period", input, tx);
  await expect(
    service.execute(
      auth,
      "bill.period",
      { ...input, context: { ...context, amountMinor: 10000 } },
      tx,
      key,
    ),
  ).rejects.toThrow("重新预览");
  expect(periods.generate).not.toHaveBeenCalled();
  await service.execute(auth, "bill.period", { ...input, context }, tx, key);
  expect(periods.generate).toHaveBeenCalledExactlyOnceWith(
    auth,
    expect.objectContaining({ expectedVersion: "v2", idempotencyKey: key, dueDate: "2026-12-15" }),
    tx,
  );
});
