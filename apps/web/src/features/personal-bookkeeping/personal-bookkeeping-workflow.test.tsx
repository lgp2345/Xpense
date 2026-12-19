import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CurrentUserResponse, PersonalEntry } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { createWebSession } from "@/services/web-session";
import { createAuthStore } from "@/stores/auth-store";
import { PersonalBookkeepingPage } from "./personal-bookkeeping-page";
import { normalizePersonalBookkeepingSearch } from "./personal-bookkeeping-search";

const entry: PersonalEntry = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "expense",
  amountMinor: 50000,
  currencyCode: "CNY",
  categoryKey: "shopping",
  occurredOn: "2026-10-01",
  note: "午餐",
  originalEntryId: null,
  refundedMinor: 0,
  refundableMinor: 50000,
  createdAt: "2026-10-01T00:00:00Z",
  updatedAt: "2026-10-01T00:00:00Z",
};
const context = (id: string): CurrentUserResponse => ({
  accessScope: "platform",
  user: {
    id,
    email: null,
    phone: null,
    isSuperAdmin: true,
    status: "active",
    initialPasswordUnchanged: false,
  },
  organization: null,
  role: null,
  permissions: [],
  session: { id: "s", clientType: "web_pc" },
});
function setup(items: PersonalEntry[] = [], page = 1) {
  const onSearchChange = vi.fn();
  const authStore = createAuthStore();
  const session = createWebSession({ authStore });
  authStore.getState().setAccessToken("test");
  authStore.getState().setCurrentUserContext(context("a"));
  const api = {
    list: vi.fn().mockResolvedValue({ items, total: items.length, page: 1, pageSize: 20 }),
    monthly: vi.fn().mockResolvedValue({
      month: "2026-11",
      currencyCode: "CNY",
      incomeMinor: 0,
      expenseMinor: 0,
      refundMinor: 0,
      netExpenseMinor: 0,
      netMinor: 0,
      expenseByCategory: [],
    }),
    create: vi.fn().mockResolvedValue(entry),
    update: vi.fn().mockResolvedValue(entry),
    delete: vi.fn().mockResolvedValue({ id: entry.id }),
  };
  session.personalBookkeepingApi = api;
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <PersonalBookkeepingPage
        session={session}
        search={normalizePersonalBookkeepingSearch({ page }, new Date("2026-11-01T00:00:00Z"))}
        onSearchChange={onSearchChange}
      />
    </QueryClientProvider>,
  );
  return { api, authStore, onSearchChange };
}
it("流水表保留备注与可退金额，切换至闰年二月重置分页和日期范围", async () => {
  const { onSearchChange } = setup([entry], 2);
  const table = within(await screen.findByRole("table", { name: "个人收支流水" }));
  expect(table.getByRole("cell", { name: "午餐" })).toBeVisible();
  expect(table.getByText(/可退 .*500\.00/)).toBeVisible();
  expect(table.getByRole("button", { name: "退款" })).toBeEnabled();
  fireEvent.change(screen.getByLabelText("统计月份"), { target: { value: "2028-02" } });
  expect(onSearchChange).toHaveBeenCalledExactlyOnceWith({
    summaryMonth: "2028-02",
    dateFrom: "2028-02-01",
    dateTo: "2028-02-29",
    originalEntryId: undefined,
    page: 1,
  });
});

it("统计月份只在选择具体月份时更新，跨年切换后按整月查询", async () => {
  const { onSearchChange } = setup();
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "选择统计月份" }));
  expect(await screen.findByRole("button", { name: "11月", pressed: true })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "下一年" }));
  expect(onSearchChange).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "2月" }));
  expect(onSearchChange).toHaveBeenCalledExactlyOnceWith({
    summaryMonth: "2027-02",
    dateFrom: "2027-02-01",
    dateTo: "2027-02-28",
    originalEntryId: undefined,
    page: 1,
  });
  expect(screen.queryByRole("button", { name: "下一年" })).toBeNull();
});

it("月份输入不完整或无效时失焦还原，按 Esc 放弃弹层中的年份切换", async () => {
  const { onSearchChange } = setup();
  const user = userEvent.setup();
  const input = screen.getByRole("textbox", { name: "统计月份" });
  await user.clear(input);
  await user.type(input, "2026-13");
  await user.tab();
  expect(input).toHaveValue("2026-11");
  await user.click(screen.getByRole("button", { name: "选择统计月份" }));
  await user.click(await screen.findByRole("button", { name: "上一年" }));
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "选择统计月份" }));
  expect(await screen.findByRole("button", { name: "11月", pressed: true })).toBeVisible();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("button", { name: "下一年" })).toBeNull());
  expect(onSearchChange).not.toHaveBeenCalled();
});

it("opens a draft, preserves failed submission, then saves and invalidates", async () => {
  const { api } = setup();
  api.create.mockRejectedValueOnce(new Error("network"));
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "记一笔" }));
  await user.type(screen.getByLabelText("金额（元）"), "12.30");
  await user.click(screen.getByRole("combobox", { name: "分类" }));
  await user.click(await screen.findByRole("option", { name: "餐饮" }));
  await user.click(screen.getByRole("button", { name: "保存" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("保存失败");
  expect(screen.getByLabelText("金额（元）")).toHaveValue("12.30");
  await user.click(screen.getByRole("button", { name: "保存" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(api.create).toHaveBeenLastCalledWith(
    expect.objectContaining({
      amountMinor: 1230,
      kind: "expense",
      categoryKey: "food",
      note: null,
    }),
  );
});
it("confirms delete and resets drafts on user change", async () => {
  const { api, authStore } = setup([entry]);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "删除" }));
  expect(api.delete).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "取消" }));
  expect(api.delete).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "记一笔" }));
  act(() => authStore.getState().setCurrentUserContext(context("b")));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});
it("starts a linked refund and validates its remaining amount", async () => {
  const { api } = setup([entry]);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "退款" }));
  fireEvent.change(await screen.findByLabelText("退款金额（元）"), { target: { value: "200.00" } });
  await user.click(screen.getByRole("button", { name: "保存退款" }));
  await waitFor(() =>
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "refund", originalEntryId: entry.id, amountMinor: 20000 }),
    ),
  );
});
it("keeps a failed deletion open and deletes only after explicit confirmation", async () => {
  const { api } = setup([entry]);
  api.delete.mockRejectedValueOnce(new Error("offline"));
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "删除" }));
  await user.click(screen.getByRole("button", { name: "确认删除" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("删除失败");
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "确认删除" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(api.delete).toHaveBeenLastCalledWith({ id: entry.id });
});
it("protects original type, category and deletion while refunds exist", async () => {
  setup([{ ...entry, refundedMinor: 10000, refundableMinor: 40000 }]);
  const user = userEvent.setup();
  const remove = await screen.findByRole("button", { name: "删除" });
  expect(remove).toHaveAttribute("aria-disabled", "true");
  await user.click(remove);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "编辑" }));
  expect(screen.getByRole("combobox", { name: "类型" })).toBeDisabled();
  expect(screen.getByRole("combobox", { name: "分类" })).toBeDisabled();
});
it("retains refund values after stale allowance is rejected and allows retry", async () => {
  const { api } = setup([entry]);
  api.create.mockRejectedValueOnce(new Error("stale allowance"));
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "退款" }));
  fireEvent.change(await screen.findByLabelText("退款金额（元）"), { target: { value: "600" } });
  await user.click(screen.getByRole("button", { name: "保存退款" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("超过可退金额");
  expect(api.create).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("退款金额（元）"), { target: { value: "200" } });
  await user.click(screen.getByRole("button", { name: "保存退款" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("保存失败");
  expect(screen.getByLabelText("退款金额（元）")).toHaveValue("200");
  await user.click(screen.getByRole("button", { name: "刷新可退额度" }));
  await user.click(screen.getByRole("button", { name: "保存退款" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});
it("ignores a late save after changing user and never submits that draft as the new user", async () => {
  const { api, authStore } = setup([entry]);
  let finish: (value: PersonalEntry) => void = () => {};
  api.update.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "编辑" }));
  await user.click(screen.getByRole("button", { name: "保存" }));
  await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
  act(() => authStore.getState().setCurrentUserContext(context("b")));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await act(async () => {
    finish(entry);
  });
  expect(api.update).toHaveBeenCalledTimes(1);
});
it("reopens a refund using an exact original lookup and corrects it without rebinding", async () => {
  const refund: PersonalEntry = {
    ...entry,
    id: "22222222-2222-4222-8222-222222222222",
    kind: "refund",
    amountMinor: 20000,
    originalEntryId: entry.id,
    refundedMinor: null,
    refundableMinor: null,
    note: "退款测试",
  };
  const { api } = setup([refund]);
  api.list.mockImplementation(async (query?: { id?: string }) => ({
    items: query?.id ? [{ ...entry, refundedMinor: 20000, refundableMinor: 30000 }] : [refund],
    total: 1,
    page: 1,
    pageSize: 20,
  }));
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "编辑" }));
  fireEvent.change(await screen.findByLabelText("退款金额（元）"), { target: { value: "500" } });
  await user.click(screen.getByRole("button", { name: "保存退款" }));
  await waitFor(() =>
    expect(api.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: refund.id, kind: "refund", amountMinor: 50000 }),
    ),
  );
  expect(api.update.mock.calls[0]?.[0]).not.toHaveProperty("originalEntryId");
  expect(api.update.mock.calls[0]?.[0]).not.toHaveProperty("categoryKey");
});

it("lets the server validate a refund correction when another tab changed its amount", async () => {
  const refund: PersonalEntry = {
    ...entry,
    id: "22222222-2222-4222-8222-222222222222",
    kind: "refund",
    amountMinor: 20000,
    originalEntryId: entry.id,
    refundedMinor: null,
    refundableMinor: null,
  };
  const { api } = setup([refund]);
  api.list.mockImplementation(async (query?: { id?: string }) => ({
    items: query?.id ? [{ ...entry, refundedMinor: 30000, refundableMinor: 20000 }] : [refund],
    total: 1,
    page: 1,
    pageSize: 20,
  }));
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "编辑" }));
  fireEvent.change(await screen.findByLabelText("退款金额（元）"), { target: { value: "450" } });
  await user.click(screen.getByRole("button", { name: "保存退款" }));
  await waitFor(() =>
    expect(api.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: refund.id, amountMinor: 45000 }),
    ),
  );
});

it("returns to the last available page after an edit removes the last matching row", async () => {
  const { api, onSearchChange } = setup([entry], 2);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "编辑" }));
  api.list.mockResolvedValue({ items: [], total: 20, page: 2, pageSize: 20 });
  await user.click(screen.getByRole("button", { name: "保存" }));
  await waitFor(() => expect(onSearchChange).toHaveBeenCalledWith({ page: 1 }));
});
