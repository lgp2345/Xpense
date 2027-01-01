import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { billingSession, page, show } from "../test-session";
import { amountFen, moneyText } from "./money";
import { SubscriptionsPage } from "./subscriptions-page";

it("预付新约按原到期日生效，实收与优惠精确到分", async () => {
  const user = userEvent.setup();
  const purchase = vi.fn().mockResolvedValue({});
  const row = {
    organizationId: "org",
    organizationName: "组织甲",
    status: "active",
    nextStart: "2027-06-15",
    rentFen: "9900",
    monthTokens: "5000000",
    remainingDays: 6,
    timezone: "Asia/Shanghai",
    version: 1,
  };
  const session = billingSession({
    purchase,
    subscriptions: vi.fn().mockResolvedValue({ ...page, items: [row], total: 1 }),
  });
  show(<SubscriptionsPage session={session} search={page} onChange={vi.fn()} />);
  await user.click(await screen.findByRole("button", { name: "续费" }));
  expect(screen.getByText(/2027-06-15/)).toBeVisible();
  for (const [label, value] of [
    ["月租（元）", "199"],
    ["月额度（Token）", "12000000"],
    ["购买月数", "3"],
    ["线下实收（元）", "590"],
  ] as const) {
    const field = screen.getByLabelText(label);
    await user.clear(field);
    await user.type(field, value);
  }
  expect(screen.getByText(/优惠 7.00 元/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "核对信息" }));
  await user.click(await screen.findByRole("button", { name: "确认提交" }));
  expect(purchase).toHaveBeenCalledWith(
    expect.objectContaining({
      mode: "renew",
      rentFen: "19900",
      paidFen: "59000",
      monthTokens: "12000000",
      startLocalDate: "2027-06-15",
    }),
  );
  expect(row.monthTokens).toBe("5000000");
});
it("金额输入不使用浮点", () => {
  expect(moneyText(amountFen.parse("92233720368547758.07"))).toBe("92233720368547758.07");
  expect(amountFen.safeParse("1.009").success).toBe(false);
});
