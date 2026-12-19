import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import { testIds } from "../../test/auth-test-helpers.js";
import { createRentalFinanceHttpHarness } from "../../test/rental-finance-http-harness.js";
import { BusinessExecutor } from "./business-executor.js";
import { CashActions, cashSchemas } from "./cash-actions.js";

const billId = randomUUID(),
  target = { kind: "bill", billId },
  occurredOn = "2026-12-13";
it("收款须明确金额，押金与退款不允许指定金额，禁止批量或覆盖版本", () => {
  expect(cashSchemas["cash.receipt"].safeParse({ target, occurredOn }).success).toBe(false);
  expect(
    cashSchemas["cash.receipt"].safeParse({ target: [target], occurredOn, amountMinor: 1 }).success,
  ).toBe(false);
  expect(
    cashSchemas["cash.receipt"].safeParse({
      target,
      occurredOn,
      amountMinor: 1,
      expectedVersion: "v1",
    }).success,
  ).toBe(false);
  expect(
    cashSchemas["cash.deposit"].safeParse({ billId, occurredOn, amountMinor: 1 }).success,
  ).toBe(false);
  expect(cashSchemas["cash.refund"].safeParse({ target, occurredOn, amountMinor: 1 }).success).toBe(
    false,
  );
});
it("只调用已选资金动作，绑定原任务标识及预览版本", async () => {
  for (const [action, method, values] of [
    ["cash.receipt", "recordReceipt", { target, occurredOn, amountMinor: 500 }],
    ["cash.deposit", "confirmDepositReceipt", { billId, occurredOn }],
    ["cash.refund", "confirmRefund", { target, occurredOn }],
    ["cash.revokeReceipt", "revokeReceipt", { entryId: randomUUID(), reason: "更正" }],
    ["cash.revokeRefund", "revokeRefund", { entryId: randomUUID(), reason: "更正" }],
  ] as const) {
    const id = randomUUID(),
      key = randomUUID(),
      write = vi.fn().mockResolvedValue({ id });
    const service = new CashActions({ [method]: write } as never);
    const auth = {} as never,
      tx = {} as never;
    expect(await service.execute(auth, action, values, tx, { version: "v1" }, key)).toBe(id);
    expect(write).toHaveBeenCalledExactlyOnceWith(
      auth,
      { ...values, expectedVersion: "v1", idempotencyKey: key },
      tx,
    );
  }
});

it("真实领域服务串联出账和部分收款，旧版余额拒绝重复收款，凭证失败回滚", async () => {
  const h = await createRentalFinanceHttpHarness();
  try {
    const auth: SessionAuthContext = {
      accessScope: "organization",
      organizationId: testIds.organization,
      userId: testIds.ownerUser,
      sessionId: randomUUID(),
      permissions: [
        "rental_contracts:read",
        "rental_bills:read",
        "rental_period_bills:generate",
        "rental_receipts:create",
      ],
      isSuperAdmin: false,
    };
    const tx = h.app.get(DatabaseTransactionService);
    const service = h.app.get(BusinessExecutor);
    const values = {
      contractId: h.financeContractId,
      periodStart: "2026-01-01",
      dueDate: "2026-08-31",
      readings: [
        { kind: "water", reading: "110" },
        { kind: "electricity", reading: "60" },
      ],
      extraFees: [],
    };
    const preview = await tx.run((t) => service.prepare(auth, "bill.period", values, t));
    const id = await tx.run((t) =>
      service.execute(
        auth,
        "bill.period",
        { ...values, context: preview.context },
        t,
        randomUUID(),
      ),
    );
    const request = {
      target: { kind: "bill", billId: id },
      amountMinor: 100,
      occurredOn: "2026-08-31",
    };
    const cash = await tx.run((t) => service.prepare(auth, "cash.receipt", request, t));
    const submit = (t: AppDbTransaction) =>
      service.execute(auth, "cash.receipt", { ...request, context: cash.context }, t, randomUUID());
    const balance = async () =>
      h.parse<{ financial: { receivedMinor: number } }>(
        await h.request(`/rental-bills/detail?id=${id}`),
      ).financial.receivedMinor;
    expect(await balance()).toBe(0);
    await expect(
      tx.run(async (t) => {
        await submit(t);
        throw Error("凭证失败");
      }),
    ).rejects.toThrow("凭证失败");
    expect(await balance()).toBe(0);
    await tx.run(submit);
    await expect(tx.run(submit)).rejects.toThrow("重新预览");
    expect(await balance()).toBe(100);
  } finally {
    await h.app.close();
  }
});
