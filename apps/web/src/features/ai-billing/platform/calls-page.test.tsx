import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { billingSession, page, show } from "../test-session";
import { CallsPage, costText } from "./calls-page";

it("区分真实零、未知、精确成本；结案需原因及二次确认，显示跳过结果", async () => {
  expect([costText(null), costText("0.00000000"), costText("12.10000000")]).toEqual([
    "—",
    "0",
    "12.1",
  ]);
  const user = userEvent.setup(),
    close = vi.fn().mockResolvedValue({ items: [{ id: "a", updated: false, reason: "已处理" }] });
  const session = billingSession({
    close,
    calls: async () => ({
      ...page,
      total: 1,
      items: [
        {
          id: "a",
          version: 2,
          calledAt: "2026-01-01T00:00:00Z",
          tokens: null,
          cost: null,
          status: "pending",
        },
      ],
    }),
  });
  show(<CallsPage session={session} search={page} onChange={vi.fn()} />);
  await user.click(await screen.findByRole("button", { name: "结案" }));
  await user.click(screen.getByText("核对信息"));
  expect(close).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText("原因"), "供应商无记录");
  await user.click(screen.getByText("核对信息"));
  await user.click(screen.getByText("确认提交"));
  expect(await screen.findByText(/已处理/)).toBeVisible();
  expect(close).toHaveBeenCalledTimes(1);
});
