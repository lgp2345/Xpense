import { expect, it } from "vitest";
import { batchPolicy } from "./chat-batch-policy.js";

it("按操作限制批量，资金及签约不得批量授权", () => {
  expect(batchPolicy("space.create", 68)).toBe(20);
  expect(batchPolicy("bill.period", 500)).toBe(50);
  expect(batchPolicy("contract.draft", 50)).toBe(10);
  expect(batchPolicy("space.update", 1000, true)).toBe(100);
  for (const action of [
    "cash.deposit",
    "cash.receipt",
    "cash.refund",
    "cash.revokeReceipt",
    "contract.confirm",
    "space.batch",
    "space.update",
  ])
    expect(() => batchPolicy(action, 2)).toThrow();
  expect(() => batchPolicy("space.create", 201)).toThrow();
  expect(() => batchPolicy("bill.period", 501)).toThrow();
});

import { vi } from "vitest";
import { ChatBatchWorker } from "./chat-batch-worker.service.js";

it.each([
  ["property.update", 1000, 100],
  ["space.update", 1000, 100],
  ["space.create", 200, 20],
  ["bill.period", 500, 50],
  ["contract.draft", 50, 10],
] as const)("%s 达到上限可分批，超过上限拒绝，恢复后只跑一批", async (action, total, size) => {
  const batchSize = batchPolicy(action, total, true);
  expect(batchSize).toBe(size);
  expect(() => batchPolicy(action, total + 1, true)).toThrow();
  const claim = { cursor: 1, batchSize, items: Array.from({ length: total }) };
  const runItem = vi.fn().mockResolvedValue(true);
  const worker = new ChatBatchWorker(
    { claimBatch: async () => claim, runItem } as never,
    { expireTasks: vi.fn() } as never,
  );
  await worker.tick();
  expect(runItem).toHaveBeenCalledTimes(size);
  expect(runItem).toHaveBeenNthCalledWith(1, claim, 1);
  expect(runItem).toHaveBeenLastCalledWith(claim, size);
});
it("暂停或失去租约后不继续处理后继项", async () => {
  const claim = { cursor: 60, batchSize: 20, items: Array.from({ length: 68 }) };
  const runItem = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
  const worker = new ChatBatchWorker(
    { claimBatch: async () => claim, runItem } as never,
    { expireTasks: vi.fn() } as never,
  );
  await worker.tick();
  expect(runItem).toHaveBeenCalledTimes(2);
  expect(runItem).toHaveBeenLastCalledWith(claim, 61);
});
