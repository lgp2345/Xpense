import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Operations } from "./operation-page";

it("按对象筛选并查看独立保存的操作详情，技术链路过期后仍展示金额", async () => {
  const row = {
    id: "op",
    action: "rental_cash.receipt_created",
    result: "succeeded",
    createdAt: "2026-12-11T00:00:00Z",
    targetId: "bill",
    targetType: "bill",
    traceId: "trace",
  };
  const api = {
    operations: vi.fn().mockResolvedValue({ items: [row], total: 1 }),
    operation: vi.fn().mockResolvedValue({ ...row, changes: { after: { amountMinor: "12000" } } }),
    trace: vi.fn().mockRejectedValue(Error("链路已过期或未采集")),
    list: vi.fn(),
    detail: vi.fn(),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Operations owner="admin" api={api} />
    </QueryClientProvider>,
  );
  await screen.findByText(row.action);
  fireEvent.change(screen.getByLabelText("对象编号"), { target: { value: "bill" } });
  fireEvent.click(screen.getByRole("button", { name: "查询" }));
  expect(api.operations).toHaveBeenCalledWith(
    expect.objectContaining({ targetId: "bill" }),
    expect.anything(),
  );
  fireEvent.click(await screen.findByRole("button", { name: "详情" }));
  expect(await screen.findByText(/12000/)).toBeTruthy();
  expect(await screen.findByText("链路已过期或未采集")).toBeTruthy();
});

it("按当前组织初始化，可改名查询、清空和重置", async () => {
  const api = {
    operations: vi.fn().mockResolvedValue({
      items: [{ id: "op", organizationName: "华南", createdAt: "2026-12-11T00:00:00Z" }],
      total: 1,
    }),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Operations owner="admin" api={api as never} organization={{ id: "org", name: "华南" }} />
    </QueryClientProvider>,
  );
  await screen.findByText("华南");
  const org = screen.getByLabelText("组织名/编号");
  expect(org).toHaveProperty("value", "华南");
  expect(api.operations.mock.lastCall?.[0]).toMatchObject({ organizationId: "org" });
  const search = screen.getByRole("button", { name: "查询" });
  fireEvent.change(org, { target: { value: "华北" } });
  fireEvent.change(screen.getByLabelText("用户名/编号"), { target: { value: " Alice " } });
  fireEvent.click(search);
  expect(api.operations.mock.lastCall?.[0]).toEqual({
    page: 1,
    pageSize: 20,
    userKeyword: "Alice",
    organizationKeyword: "华北",
  });
  await waitFor(() => expect(search).toBeEnabled());
  fireEvent.change(org, { target: { value: "" } });
  fireEvent.click(search);
  expect(api.operations.mock.lastCall?.[0]).toEqual({
    page: 1,
    pageSize: 20,
    userKeyword: "Alice",
  });
  await waitFor(() => expect(search).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "重置" }));
  expect(org).toHaveProperty("value", "华南");
  expect(api.operations.mock.lastCall?.[0]).toMatchObject({ organizationId: "org" });
});

it("使用可折叠筛选和列显隐，列表请求失败可重试并显示空状态", async () => {
  const api = {
    operations: vi
      .fn()
      .mockRejectedValueOnce(new Error("加载失败"))
      .mockResolvedValue({ items: [], total: 0 }),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Operations owner="admin" api={api as never} />
    </QueryClientProvider>,
  );
  expect(screen.getByRole("status")).toHaveAccessibleName("正在加载操作日志...");
  expect(await screen.findByRole("alert")).toHaveTextContent("加载失败");
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  expect(await screen.findByText("没有匹配的操作日志。")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "列显隐" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "收起筛选" }));
  expect(screen.getByRole("button", { name: "展开筛选" })).toBeInTheDocument();
  expect(api.operations).toHaveBeenCalledTimes(2);
});

it("同条件查询和重置各重新请求一次，等待时禁用查询", async () => {
  const api = { operations: vi.fn().mockResolvedValue({ items: [], total: 0 }) };
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { staleTime: 30000 } } })}
    >
      <Operations owner="admin" api={api as never} />
    </QueryClientProvider>,
  );
  await screen.findByText("没有匹配的操作日志。");
  const button = screen.getByRole("button", { name: "查询" });
  fireEvent.click(button);
  expect(api.operations).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "重置" }));
  expect(api.operations).toHaveBeenCalledTimes(3);
});
