import { expect, it, vi } from "vitest";
import type { AppDb } from "../../db/db.module.js";
import { PersonalStatisticsRepository } from "./personal-statistics.repository.js";

it("keeps cross-month refund negative and income unchanged", async () => {
  const db = {
    execute: vi
      .fn()
      .mockResolvedValue([{ kind: "refund", categoryKey: "shopping", amount: "50000" }]),
  };
  expect(
    await new PersonalStatisticsRepository(db as unknown as AppDb).monthly("user-a", "2026-11"),
  ).toEqual({
    month: "2026-11",
    currencyCode: "CNY",
    incomeMinor: 0,
    expenseMinor: 0,
    refundMinor: 50000,
    netExpenseMinor: -50000,
    netMinor: 50000,
    expenseByCategory: [
      { categoryKey: "shopping", amountMinor: 0, refundMinor: 50000, netExpenseMinor: -50000 },
    ],
  });
});
it("rejects aggregate overflow before number conversion", async () => {
  const db = {
    execute: vi
      .fn()
      .mockResolvedValue([{ kind: "income", categoryKey: "salary", amount: "9007199254740992" }]),
  };
  await expect(
    new PersonalStatisticsRepository(db as unknown as AppDb).monthly("u", "2026-11"),
  ).rejects.toThrow("统计金额超出支持范围");
});
it("calculates ordinary monthly totals and all category amounts exactly", async () => {
  const db = {
    execute: vi.fn().mockResolvedValue([
      { kind: "income", categoryKey: "salary", amount: "100000" },
      { kind: "expense", categoryKey: "food", amount: "3000" },
      { kind: "expense", categoryKey: "transport", amount: "2000" },
    ]),
  };
  const result = await new PersonalStatisticsRepository(db as unknown as AppDb).monthly(
    "a",
    "2026-11",
  );
  expect(result).toMatchObject({
    incomeMinor: 100000,
    expenseMinor: 5000,
    refundMinor: 0,
    netExpenseMinor: 5000,
    netMinor: 95000,
  });
  expect(result.expenseByCategory).toEqual([
    { categoryKey: "food", amountMinor: 3000, refundMinor: 0, netExpenseMinor: 3000 },
    { categoryKey: "transport", amountMinor: 2000, refundMinor: 0, netExpenseMinor: 2000 },
  ]);
});
it("returns a complete zero summary for empty months", async () => {
  const result = await new PersonalStatisticsRepository({
    execute: vi.fn().mockResolvedValue([]),
  } as unknown as AppDb).monthly("a", "0001-01");
  expect(result).toEqual({
    month: "0001-01",
    currencyCode: "CNY",
    incomeMinor: 0,
    expenseMinor: 0,
    refundMinor: 0,
    netExpenseMinor: 0,
    netMinor: 0,
    expenseByCategory: [],
  });
});
it("rejects net balance overflow even if income and refund are each safe", async () => {
  const db = {
    execute: vi.fn().mockResolvedValue([
      { kind: "income", categoryKey: "salary", amount: "9007199254740991" },
      { kind: "refund", categoryKey: "food", amount: "1" },
    ]),
  };
  await expect(
    new PersonalStatisticsRepository(db as unknown as AppDb).monthly("a", "2026-11"),
  ).rejects.toThrow("统计金额超出支持范围");
});
