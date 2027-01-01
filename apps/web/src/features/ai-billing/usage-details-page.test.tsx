import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { billingSession, page, show } from "./test-session";
import { UsageDetailsPage } from "./usage-details-page";

it("明细权限不读概览，不显示成本和内容，筛选重置页码", async () => {
  const usage = vi.fn(),
    onChange = vi.fn(),
    user = userEvent.setup();
  const session = billingSession(
    {
      usage,
      usageDetails: vi.fn().mockResolvedValue({
        items: [
          {
            memberId: "m",
            name: "乙",
            calledAt: "2027-03-01T20:50:00Z",
            scope: "personal",
            model: "A",
            tokens: null,
            cost: "不可见价格",
            text: "不可见回复",
          },
        ],
        timezone: "Asia/Shanghai",
        total: 22,
      }),
    },
    ["ai_usage:details"],
  );
  show(<UsageDetailsPage session={session} search={{ ...page, page: 2 }} onChange={onChange} />);
  expect(await screen.findByText("乙")).toBeVisible();
  expect(screen.queryByText(/不可见/)).toBeNull();
  expect(usage).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText("成员姓名"), "张");
  await user.click(screen.getByRole("button", { name: "查询" }));
  expect(onChange).toHaveBeenCalledWith({ ...page, keyword: "张" });
});
