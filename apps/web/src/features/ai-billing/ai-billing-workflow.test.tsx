import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { createAiBillingApi } from "@/services/ai-billing-api";
import type { ApiClient } from "@/services/api-client";
import { ApiError } from "@/services/api-error";
import { PaymentsPage } from "./platform/payments-page";
import { RetentionForm } from "./platform/retention-form";
import { billingSession, page, show } from "./test-session";

it("实收更正通过真实 API 封装发送，版本冲突刷新余额且不能再次提交", async () => {
  const user = userEvent.setup();
  const row = {
    organizationId: "o",
    name: "测试",
    subscriptionId: "s",
    version: 1,
    paidFen: "27000",
    dueFen: "30000",
    discountFen: "3000",
    refundedFen: "0",
    refundableFen: "27000",
    history: [{ id: "r", kind: "receipt", amountFen: "27000", businessDate: "2026-01-01" }],
  };
  const get = vi.fn().mockResolvedValue({ ...page, total: 1, items: [row] });
  const post = vi.fn().mockRejectedValue(new ApiError(409, "CONFLICT", "已更改"));
  const session = billingSession(createAiBillingApi({ get, post } as unknown as ApiClient));
  show(<PaymentsPage session={session} search={page} onChange={vi.fn()} />);
  await user.click(await screen.findByText("凭证记录"));
  await user.click(screen.getByRole("button", { name: "更正收款" }));
  expect(screen.queryByLabelText(/服务截止日/)).toBeNull();
  const amount = screen.getByLabelText("金额（元）");
  await user.clear(amount);
  await user.type(amount, "260");
  await user.type(screen.getByLabelText("原因"), "核对后修正");
  await user.click(screen.getByText("核对信息"));
  await user.click(screen.getByText("确认提交"));
  expect(await screen.findByText(/已刷新列表/)).toBeVisible();
  expect(get).toHaveBeenCalledTimes(2);
  expect(post).toHaveBeenCalledWith(
    "/platform/ai-payments/record",
    expect.objectContaining({
      kind: "correct-receipt",
      amountFen: "26000",
      originalEventId: "r",
      expectedVersion: 1,
    }),
  );
  expect(screen.queryByText("核对信息")).toBeNull();
  expect(screen.getByLabelText("金额（元）")).toHaveValue("260");
});
it("保留期限需独立确认，提交仅更新版本与月数", async () => {
  const user = userEvent.setup(),
    post = vi.fn().mockResolvedValue({}),
    get = vi.fn().mockResolvedValue({ months: 12, version: 3 });
  const session = billingSession(createAiBillingApi({ get, post } as unknown as ApiClient));
  show(<RetentionForm session={session} onClose={vi.fn()} />);
  const input = await screen.findByLabelText(/保留月数/);
  expect(input).toHaveValue("12");
  await user.clear(input);
  await user.type(input, "6");
  await user.click(screen.getByText("核对信息"));
  expect(post).not.toHaveBeenCalled();
  await user.click(screen.getByText("确认提交"));
  expect(post).toHaveBeenCalledWith("/platform/ai-retention/update", {
    expectedVersion: 3,
    months: 6,
    requestId: expect.any(String),
  });
});
