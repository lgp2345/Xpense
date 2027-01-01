import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { AiBillingApi } from "@/services/ai-billing-api";
import type { MyUsage } from "@/services/ai-billing-types";
import { MyUsageSheet } from "./my-usage-sheet";

it.each([
  true,
  false,
])("组织概览可见 %s，展开后查看本人、已删除会话汇总和历史账期，失败可重试，Esc 关闭", async (visible) => {
  const user = userEvent.setup();
  const current: MyUsage = {
    periodId: "a",
    start: "2027-05-01",
    end: "2027-06-01",
    used: "800000",
    limit: "500000",
    remaining: "0",
    sharedUsagePercent: null,
    orgUsed: "800000",
    orgLimit: "1000000",
    orgRemaining: "200000",
    ...(!visible && { orgUsed: null, orgLimit: null, orgRemaining: null }),
    daily: [],
    status: "active",
    daysRemaining: 5,
    resetAt: null,
    timezone: "Asia/Shanghai",
  };
  const api = {
    periods: vi.fn().mockResolvedValue({
      items: [current, { periodId: "b", start: "2027-04-01", end: "2027-05-01" }],
      total: 2,
    }),
    me: vi.fn().mockResolvedValue({
      ...current,
      periodId: "b",
      used: "25",
      ...(!visible && { limit: null, remaining: null, sharedUsagePercent: "65" }),
    }),
    conversations: vi
      .fn()
      .mockRejectedValueOnce(Error())
      .mockResolvedValue({
        items: [
          {
            title: "不可显示",
            deletedCount: 2,
            messages: 2,
            tokens: "100",
            lastUsedAt: "2027-05-01T05:00:00Z",
          },
        ],
        total: 1,
      }),
  };
  const onOpenChange = vi.fn(),
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (open: boolean) => (
    <QueryClientProvider client={client}>
      <MyUsageSheet
        open={open}
        onOpenChange={onOpenChange}
        api={api as unknown as AiBillingApi}
        scope={{ identity: "a", space: "organization" }}
        current={current}
      />
    </QueryClientProvider>
  );
  const { rerender } = render(view(false));
  expect(api.periods).not.toHaveBeenCalled();
  rerender(view(true));
  await user.click(await screen.findByRole("button", { name: "重试" }));
  expect(await screen.findByText("已删除会话（2 个）")).toBeVisible();
  expect(screen.queryByText("不可显示")).toBeNull();
  expect(screen.getByText(/160%/)).toBeVisible();
  expect(!!screen.queryByText("组织用量")).toBe(visible);
  await user.click(screen.getByRole("combobox", { name: "账期" }));
  await user.click(await screen.findByRole("option", { name: /2027-04-01/ }));
  expect(await screen.findByText(visible ? /0.01%/ : /共享额度使用率 65%/)).toBeVisible();
  for (const label of ["组织用量", "组织剩余", "组织额度"])
    expect(!!screen.queryByText(label)).toBe(visible);
  expect(api.me).toHaveBeenCalledWith(
    { scope: "organization", periodId: "b" },
    expect.any(AbortSignal),
  );
  await user.keyboard("{Escape}");
  expect(onOpenChange.mock.calls.at(-1)?.[0]).toBe(false);
});
