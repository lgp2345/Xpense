import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { PersonalMonthlySummary } from "./personal-monthly-summary";

it("分类表按退款前消费金额计算占比，并分别显示退款和净支出", () => {
  render(
    <PersonalMonthlySummary
      summary={{
        month: "2026-11",
        currencyCode: "CNY",
        incomeMinor: 0,
        expenseMinor: 10000,
        refundMinor: 1250,
        netExpenseMinor: 8750,
        netMinor: -8750,
        expenseByCategory: [
          { categoryKey: "food", amountMinor: 2500, refundMinor: 1250, netExpenseMinor: 1250 },
          { categoryKey: "shopping", amountMinor: 7500, refundMinor: 0, netExpenseMinor: 7500 },
        ],
      }}
    />,
  );
  const table = within(screen.getByRole("table", { name: "消费分类占比" }));
  const row = within(table.getByRole("row", { name: /餐饮/ }));
  expect(row.getByText(/25\.00/)).toBeVisible();
  expect(row.getAllByText(/12\.50/)).toHaveLength(2);
  expect(row.getByText("25.0%")).toBeVisible();
});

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
