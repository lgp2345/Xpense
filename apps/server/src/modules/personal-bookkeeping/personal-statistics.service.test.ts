import { expect, it, vi } from "vitest";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import type { PersonalStatisticsRepository } from "./personal-statistics.repository.js";
import { PersonalStatisticsService } from "./personal-statistics.service.js";

it("uses only the authenticated user and requested month", async () => {
  const summary = {
    month: "2026-11",
    incomeMinor: 100000,
    expenseMinor: 5000,
    refundMinor: 0,
    netExpenseMinor: 5000,
    netMinor: 95000,
    currencyCode: "CNY",
    expenseByCategory: [],
  };
  const repository = { monthly: vi.fn().mockResolvedValue(summary) };
  const service = new PersonalStatisticsService(
    repository as unknown as PersonalStatisticsRepository,
  );
  expect(
    await service.monthly({ userId: "a", organizationId: "x" } as SessionAuthContext, {
      month: "2026-11",
    }),
  ).toBe(summary);
  expect(repository.monthly).toHaveBeenCalledWith("a", "2026-11");
  repository.monthly.mockRejectedValue(new Error("query with private amounts"));
  await expect(
    service.monthly({ userId: "a" } as SessionAuthContext, { month: "2026-11" }),
  ).rejects.toThrow("个人记账操作失败");
});
