import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { billingSession, page, show } from "../test-session";
import { PaymentsPage } from "./payments-page";

it("更正仅关联原退款，保留三条凭证，金额不能多于两位小数", async () => {
  const user = userEvent.setup(),
    changePayment = vi.fn().mockResolvedValue({});
  const row = {
    name: "甲",
    subscriptionId: "s",
    organizationId: "o",
    version: 3,
    paidFen: "27000",
    dueFen: "30000",
    discountFen: "3000",
    refundedFen: "10000",
    refundableFen: "17000",
    status: "部分退款",
    history: [
      { id: "r", kind: "receipt", amountFen: "27000" },
      { id: "a", kind: "refund", amountFen: "12000" },
      {
        id: "b",
        kind: "correct-refund",
        amountFen: "10000",
        originalEventId: "a",
        serviceEnd: "2026-02-28",
        businessDate: "2026-02-10",
      },
    ],
  };
  const session = billingSession({
    changePayment,
    payments: async () => ({ ...page, total: 1, items: [row] }),
  });
  show(<PaymentsPage session={session} search={page} onChange={vi.fn()} />);
  expect(await screen.findByText("170.00")).toBeVisible();
  await user.click(screen.getByText("凭证记录"));
  expect(screen.getByText("120.00")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "更正退款" }));
  const field = screen.getByLabelText("金额（元）");
  expect(field).toHaveValue("100.00");
  await user.type(field, "1");
  await user.click(screen.getByText("核对信息"));
  expect(await screen.findByText(/最多两位小数/)).toBeVisible();
  await user.clear(field);
  await user.type(field, "90");
  await user.type(screen.getByLabelText("原因"), "录入错误");
  await user.click(screen.getByText("核对信息"));
  await user.click(screen.getByText("确认提交"));
  expect(changePayment).toHaveBeenCalledWith(
    "correct-refund",
    expect.objectContaining({ amountFen: "9000", expectedVersion: 3, originalEventId: "a" }),
  );
});
