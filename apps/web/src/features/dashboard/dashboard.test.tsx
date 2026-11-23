import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterContextProvider } from "@tanstack/react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import { type PermissionKey, personalToday } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { createAppRouter } from "@/router";
import { createWebSession } from "@/services/web-session";
import { createAuthStore } from "@/stores/auth-store";
import { Dashboard } from "./dashboard";

const summary = {
  month: personalToday(new Date()).slice(0, 7),
  currencyCode: "CNY" as const,
  incomeMinor: 120000,
  expenseMinor: 50000,
  refundMinor: 1000,
  netExpenseMinor: 49000,
  netMinor: 71000,
  expenseByCategory: [
    {
      categoryKey: "transport" as const,
      amountMinor: 10000,
      refundMinor: 0,
      netExpenseMinor: 10000,
    },
    { categoryKey: "food" as const, amountMinor: 40000, refundMinor: 1000, netExpenseMinor: 39000 },
  ],
};
function setup(permissions: PermissionKey[] = []) {
  const authStore = createAuthStore({
    status: "authenticated",
    currentUser: {
      id: "user",
      status: "active",
      email: null,
      phone: null,
      isSuperAdmin: false,
      initialPasswordUnchanged: false,
    },
    currentOrganization: {
      id: "org",
      name: "测试组织",
      baseCurrency: "CNY",
      timezone: "Asia/Shanghai",
      status: "active",
    },
    permissions,
  });
  const session = createWebSession({ authStore });
  const monthly = vi.spyOn(session.personalBookkeepingApi, "monthly").mockResolvedValue(summary);
  const bills = vi.spyOn(session.rentalBillsApi, "listBills").mockResolvedValue({
    items: [],
    total: 24,
    pageSize: 1,
    page: 1,
    coverage: null,
    totals: {
      byCurrency: ["CNY", "USD"].map((currencyCode) => ({
        currencyCode,
        rentAmountMinor: 100,
        depositAmountMinor: 0,
        financial: {
          receivedMinor: 100,
          refundedMinor: 0,
          outstandingMinor: 50500,
          refundableMinor: 1010,
        },
      })),
    },
  });
  const contracts = vi.fn().mockResolvedValue({ items: [], total: 0, pageSize: 3, page: 1 });
  session.rentalApi.listContracts = contracts;
  const router = createAppRouter({ session, history: createMemoryHistory() });
  const show = () =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RouterContextProvider router={router}>
          <Dashboard session={session} />
        </RouterContextProvider>
      </QueryClientProvider>,
    );
  return { monthly, bills, contracts, show };
}
it("展示个人本月结余与退款前消费占比，无租赁权限时不查询组织数据", async () => {
  const { show, bills, contracts, monthly } = setup();
  show();
  expect(screen.getByRole("heading", { name: "仪表盘" })).toBeInTheDocument();
  expect(await screen.findByText("¥710.00")).toBeInTheDocument();
  expect(monthly).toHaveBeenCalledWith({ month: summary.month }, expect.anything());
  expect(screen.getByText("80%")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "查看账本" })).toHaveAttribute(
    "href",
    expect.stringContaining("/personal/bookkeeping"),
  );
  expect(bills).not.toHaveBeenCalled();
  expect(contracts).not.toHaveBeenCalled();
});
it("展示全量有效账单的分币种汇总与临期合同入口", async () => {
  const { show, contracts, bills } = setup(["rental_bills:read", "rental_contracts:read"]);
  show();
  expect(await screen.findByText("$505.00")).toBeInTheDocument();
  expect(screen.getByText("¥505.00")).toBeInTheDocument();
  expect(screen.getByText("24 张有效账单")).toBeInTheDocument();
  expect(bills).toHaveBeenCalledWith(expect.objectContaining({ status: "active", pageSize: 1 }));
  expect(contracts).toHaveBeenCalledWith(expect.objectContaining({ status: "expiring_soon" }));
  expect(screen.getByText("未来 30 天暂无合同到期")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "查看合同" })).toHaveAttribute(
    "href",
    expect.stringContaining("expiring_soon"),
  );
});
it("个人月报失败时仍能查看租赁信息，并可单独重试", async () => {
  const { show, monthly, contracts } = setup(["rental_bills:read"]);
  monthly.mockRejectedValueOnce(new Error("offline"));
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent("月报");
  expect(await screen.findByText("$505.00")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  expect(await screen.findByText("¥710.00")).toBeInTheDocument();
  expect(contracts).not.toHaveBeenCalled();
});

it("只有退款时保留负净支出，消费分类显示空状态", async () => {
  const { show, monthly } = setup();
  monthly.mockResolvedValue({
    ...summary,
    incomeMinor: 0,
    expenseMinor: 0,
    refundMinor: 1289,
    netMinor: 1289,
    netExpenseMinor: -1289,
    expenseByCategory: [
      { categoryKey: "food", amountMinor: 0, refundMinor: 1289, netExpenseMinor: -1289 },
    ],
  });
  show();
  expect(await screen.findByText("-¥12.89")).toBeInTheDocument();
  expect(screen.getByText("本月暂无消费记录")).toBeInTheDocument();
});
it("合同提醒使用实际结束日并可打开该合同", async () => {
  const { show, contracts, bills } = setup(["rental_contracts:read"]);
  contracts.mockResolvedValue({
    total: 7,
    page: 1,
    pageSize: 3,
    items: [
      {
        id: "abc",
        propertyName: "临江公寓",
        contractNumber: "HT-017",
        endDate: "2027-01-12T23:59:59",
        actualEndDate: "2026-11-26T23:59:59",
      },
    ],
  });
  show();
  const link = await screen.findByRole("link", { name: /临江公寓/ });
  expect(link).toHaveTextContent("2026-11-26 到期");
  expect(link).toHaveAttribute("href", "/rentals/contracts/abc");
  expect(screen.getByText("7")).toBeInTheDocument();
  expect(bills).not.toHaveBeenCalled();
});
