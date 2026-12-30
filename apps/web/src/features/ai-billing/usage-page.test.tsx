import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { usageSearch } from "./billing-search";
import { billingSession, page, show } from "./test-session";
import { UsagePage } from "./usage-page";

it("组织只读概览展示共享池、到期提示和零值", async () => {
  const session = billingSession(
    {
      usage: vi.fn().mockResolvedValue({
        ...page,
        items: [{ memberId: "m", name: "甲", messages: 0, tokens: "0" }],
        total: 1,
        timezone: "Asia/Shanghai",
        summary: {
          orgLimit: "1000",
          orgUsed: "1000",
          orgRemaining: "0",
          status: "active",
          daysRemaining: 4,
          daily: [],
        },
      }),
    },
    ["ai_usage:read"],
  );
  show(<UsagePage session={session} search={page} onChange={vi.fn()} />);
  expect(await screen.findByText("甲")).toBeVisible();
  expect(screen.getByText(/4 天后到期/)).toBeVisible();
  expect(screen.getAllByText("0").length).toBeGreaterThan(1);
});
it("URL 仅接受有效范围和日期", () => {
  expect(
    usageSearch({
      scope: "platform",
      from: "2027-02-30",
      keyword: " 乙 ",
      page: -2,
      pageSize: 101,
    }),
  ).toEqual({ ...page, keyword: "乙" });
});
