import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { QuotaForm } from "./quota-form";
import { billingSession, show } from "./test-session";

it("默认保留临时值，允许低于用量，拒绝超上限", async () => {
  const user = userEvent.setup(),
    updateQuota = vi.fn().mockResolvedValue({});
  const row = {
    username: "甲",
    userId: "u",
    version: 1,
    periodId: "p",
    platformCap: "500000",
    used: "800000",
    longTerm: "200",
    temporary: "100",
    effective: "100",
    personalRemaining: "0",
    orgRemaining: "40",
  };
  show(
    <QuotaForm
      session={billingSession({ updateQuota }, ["ai_quotas:update"])}
      targets={[row]}
      onClose={vi.fn()}
    />,
  );
  expect(screen.getByRole("checkbox", { name: "保留本期临时额度" })).toBeChecked();
  const input = screen.getByLabelText("额度（Token）");
  await user.clear(input);
  await user.type(input, "500001");
  expect(input).toHaveValue("500001");
  await user.click(screen.getByRole("button", { name: "核对调整" }));
  expect(await screen.findByText(/不得超过平台上限/)).toBeVisible();
  await user.clear(input);
  await user.type(input, "0");
  await user.click(screen.getByRole("button", { name: "核对调整" }));
  await user.click(await screen.findByRole("button", { name: "确认提交" }));
  expect(updateQuota).toHaveBeenCalledWith(
    expect.objectContaining({ limit: "0", keepTemporary: true, userId: "u" }),
  );
});
