import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Operations } from "./operation-page";

vi.mock("@/components/layout/secondary-page-layout", () => ({
  SecondaryPageLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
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
