import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { allowedBusiness, businessSchemas } from "./business-actions.js";
import { ContractActions } from "./contract-actions.js";
import { settlementSummary } from "./settlement-actions.js";

it("新建只能创建草稿，不签约，不附加实收", async () => {
  const id = randomUUID(),
    propertyId = randomUUID();
  const contracts = { create: vi.fn().mockResolvedValue({ id }), createConfirmed: vi.fn() };
  const actions = new ContractActions(contracts as never, {} as never, {} as never, {} as never);
  expect(
    await actions.execute(
      {} as never,
      "contract.draft",
      { propertyId },
      {} as never,
      {},
      randomUUID(),
    ),
  ).toBe(id);
  expect(contracts.createConfirmed).not.toHaveBeenCalled();
  expect(
    businessSchemas["contract.draft"].safeParse({ propertyId, receivedMinor: 100 }).success,
  ).toBe(false);
});
it("签约权限不隐含结算，模型不得指定财务版本或请求键", () => {
  expect(
    allowedBusiness({
      isSuperAdmin: false,
      permissions: ["rental_contracts:read", "rental_contracts:update"],
    }),
  ).not.toContain("settlement.confirm");
  expect(
    businessSchemas["settlement.confirm"].safeParse({
      contractId: randomUUID(),
      extraFees: [],
      expectedVersion: "fake",
      idempotencyKey: randomUUID(),
    }).success,
  ).toBe(false);
});
it("结算缺项时不允许确认，核对金额使用领域结果", () => {
  expect(() =>
    settlementSummary({ canConfirm: false, missingFields: ["终读数"] } as never),
  ).toThrow("终读数");
  expect(
    settlementSummary({ canConfirm: true, differenceMinor: -100, version: "v1" } as never),
  ).toMatchObject({ differenceMinor: -100, version: "v1" });
});

it("合同工具均可序列化，禁止一步创建已签约合同", () => {
  for (const [name, schema] of Object.entries(businessSchemas)) {
    expect(name).not.toContain("createConfirmed");
    expect(schema.toJSONSchema({ io: "input" })).toBeDefined();
  }
});
it("租期冲突时提示重新选择，不创建合同", async () => {
  const contracts = {
    checkAvailability: vi.fn().mockResolvedValue({ available: false }),
    create: vi.fn(),
  };
  const actions = new ContractActions(contracts as never, {} as never, {} as never, {} as never);
  const tx = { select: () => tx, from: () => tx, where: () => tx, for: () => tx, limit: () => [] };
  await expect(
    actions.prepareContract(
      {
        accessScope: "organization",
        organizationId: randomUUID(),
        userId: randomUUID(),
        sessionId: randomUUID(),
        isSuperAdmin: true,
        permissions: [],
      },
      "contract.draft",
      {
        propertyId: randomUUID(),
        startDate: "2026-12-01",
        endDate: "2026-12-31",
        spaces: [{ spaceId: randomUUID() }],
      },
      tx as never,
    ),
  ).rejects.toThrow("租期冲突");
  expect(contracts.create).not.toHaveBeenCalled();
});
it("终止不连带结算，续租返回新草稿，撤回和承租人变更各自执行", async () => {
  const id = randomUUID(),
    renewed = randomUUID();
  const lifecycle = {
    terminate: vi.fn().mockResolvedValue({ id }),
    renew: vi.fn().mockResolvedValue({ id: renewed }),
    revokeTermination: vi.fn().mockResolvedValue({ id }),
  };
  const parties = { changeParties: vi.fn().mockResolvedValue({ id }) };
  const settlements = { confirm: vi.fn() };
  const actions = new ContractActions(
    {} as never,
    lifecycle as never,
    parties as never,
    settlements as never,
  );
  const exec = (action: Parameters<typeof actions.execute>[1], values: Record<string, unknown>) =>
    actions.execute({} as never, action, values, {} as never, {}, randomUUID());
  expect(
    await exec("contract.terminate", { id, reason: "退租", terminationDate: "2026-12-31" }),
  ).toBe(id);
  expect(await exec("contract.revoke", { id, reason: "撤销预约" })).toBe(id);
  expect(await exec("contract.renew", { id })).toBe(renewed);
  expect(
    await exec("contract.parties", {
      id,
      reason: "变更",
      effectiveDate: "2026-12-14",
      parties: [{ tenantId: randomUUID(), isPrimaryPayer: true }],
    }),
  ).toBe(id);
  expect(settlements.confirm).not.toHaveBeenCalled();
});
