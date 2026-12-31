import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { callSearch, reportSearch } from "../billing-search";
import { billingSession, page, show } from "../test-session";
import { CallsPage } from "./calls-page";
import { OverviewPage } from "./overview-page";
import { PaymentsPage } from "./payments-page";
import { SubscriptionsPage } from "./subscriptions-page";
import { PlatformUsagePage } from "./usage-page";

it.each([
  OverviewPage,
  SubscriptionsPage,
  PaymentsPage,
  CallsPage,
  PlatformUsagePage,
])("%s 支持同一输入框查询组织名称或编号", async (Page) => {
  const user = userEvent.setup(),
    onChange = vi.fn();
  const list = async () => ({ ...page, total: 0, items: [] });
  const session = billingSession({
    overview: async () => ({ tokens: "0", platformTokens: "0" }),
    subscriptions: list,
    payments: list,
    calls: list,
    reports: list,
  });
  show(<Page session={session} search={{ ...page, page: 2 }} onChange={onChange} />);
  const input = screen.getByLabelText("组织名称/编号");
  for (const keyword of ["华南", "00000000-0000-4000-8000-000000000001"]) {
    await user.clear(input);
    await user.type(input, ` ${keyword} `);
    await user.click(screen.getByRole("button", { name: "查询" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ...page, keyword }));
  }
});
it("旧组织链接可回填新筛选框并能清空", () => {
  const organizationId = "00000000-0000-4000-8000-000000000001";
  for (const parse of [reportSearch, callSearch]) {
    expect(parse({ organizationId })).toEqual({ ...page, keyword: organizationId });
    expect(parse({ ...parse({ organizationId }), keyword: "" })).toEqual({ ...page, keyword: "" });
  }
});
