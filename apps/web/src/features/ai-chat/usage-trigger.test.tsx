import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { AiBillingApi } from "@/services/ai-billing-api";
import type { MyUsage } from "@/services/ai-billing-types";
import { ChatComposer } from "./chat-composer";
import { UsageTrigger } from "./usage-trigger";
import { Entitlement, serviceMessage } from "./use-chat-entitlement";

const current: MyUsage = {
  periodId: "p",
  start: "2027-05-01",
  end: "2027-06-01",
  used: "800000",
  limit: "500000",
  remaining: "0",
  sharedUsagePercent: null,
  orgUsed: "800000",
  orgLimit: "1000000",
  orgRemaining: "200000",
  daily: [],
  status: "active",
  daysRemaining: 5,
  resetAt: null,
  timezone: "Asia/Shanghai",
};

it("到期提示有级别，额度用尽不影响服务", () => {
  for (const daysRemaining of [8, 7, 4, 3, 1]) {
    const state = serviceMessage({ ...current, daysRemaining });
    expect(!!state.banner).toBe(daysRemaining <= 3);
    expect(!!state.hint).toBe(daysRemaining <= 7);
    expect(state.blocked).toBeUndefined();
  }
  for (const status of ["unopened", "expired", "paused"] as const)
    expect(serviceMessage({ ...current, status, daysRemaining: 0 }).blocked).toBeTruthy();
});
it("实际比例160%，圆环封顶，点击不提交", async () => {
  const open = vi.fn(),
    submit = vi.fn();
  render(
    <form onSubmit={submit}>
      <UsageTrigger summary={current} onOpen={open} />
    </form>,
  );
  const user = userEvent.setup();
  const ring = screen.getByRole("button", { name: /我的 AI 用量/ });
  await user.hover(ring);
  expect(await screen.findByRole("tooltip")).toHaveTextContent("160%");
  expect(ring.querySelector("circle:last-child")).toHaveAttribute("stroke-dasharray", "100 100");
  await user.click(ring);
  expect(open).toHaveBeenCalledOnce();
  expect(submit).not.toHaveBeenCalled();
});
it("生成期间打开侧栏保留草稿，到期仍可停止", async () => {
  const user = userEvent.setup();
  const onSend = vi.fn(),
    stop = vi.fn();
  const expired = { ...current, status: "expired" as const };
  const api = {
    periods: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    conversations: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  } as unknown as AiBillingApi;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Entitlement
        value={{
          ...serviceMessage(expired),
          summary: expired,
          scope: { identity: "u", space: "personal" },
          api,
        }}
      >
        <ChatComposer
          draft="草稿"
          onDraft={() => {}}
          onSend={onSend}
          onStop={stop}
          running
          disabledReason="AI 服务已到期"
        />
      </Entitlement>
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: /我的 AI 用量/ }));
  await screen.findByRole("dialog", { name: "我的 AI 用量" });
  await user.keyboard("{Escape}");
  const input = screen.getByRole("textbox");
  expect(input).toHaveValue("草稿");
  await user.click(input);
  await user.keyboard("{Enter}");
  expect(onSend).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "停止生成" }));
  expect(stop).toHaveBeenCalledOnce();
});

it.each([
  [null, false, null, null],
  [null, false, "共享额度使用率 65%", "65"],
  [null, false, "共享额度使用率 0%", "0"],
  ["500000", false, "个人使用率 160%", null],
  [null, true, "组织使用率 80%", null],
] as const)("个人额度 %s、组织概览可见 %s 时选择正确的进度", async (limit, visible, rate, sharedUsagePercent) => {
  const summary = {
    ...current,
    limit,
    sharedUsagePercent,
    ...(!visible && { orgUsed: null, orgRemaining: null, orgLimit: null }),
  };
  render(<UsageTrigger summary={summary} onOpen={vi.fn()} />);
  const button = screen.getByRole("button", { name: "我的 AI 用量" });
  expect(!!button.querySelector("circle")).toBe(!!rate);
  await userEvent.setup().hover(button);
  const tip = await screen.findByRole("tooltip");
  expect(tip).toHaveTextContent("个人已用 800,000");
  expect(tip).toHaveTextContent("5 天后到期");
  if (rate) expect(tip).toHaveTextContent(rate);
  else expect(tip).not.toHaveTextContent("使用率");
  if (visible) expect(tip).toHaveTextContent("组织总额度 1,000,000");
  else expect(tip).not.toHaveTextContent(/组织总额度|组织已用|组织使用率|200,000/);
});
