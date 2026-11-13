import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { PersonalMonthlySummary } from "./personal-monthly-summary";

it("shows refund-only months with negative net expense and no percentage", () => {
  render(
    <PersonalMonthlySummary
      summary={{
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
      }}
    />,
  );
  expect(screen.getByText("2026-11 整月统计")).toBeInTheDocument();
  expect(screen.getByText("本月暂无消费")).toBeInTheDocument();
  expect(screen.getByText("—")).toBeInTheDocument();
  expect(screen.getAllByText(/-.*500\.00/)).toHaveLength(2);
});
