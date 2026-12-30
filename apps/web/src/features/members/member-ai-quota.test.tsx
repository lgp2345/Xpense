import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { billingSession, show } from "../ai-billing/test-session";
import { MemberAiQuota } from "./member-ai-quota";

it("成员单改入口仅加载选中人的版本", async () => {
  const targets = vi
    .fn()
    .mockResolvedValue({ items: [{ username: "甲", userId: "u", periodId: "p", version: 1 }] });
  show(<MemberAiQuota userId="u" session={billingSession({ targets }, ["ai_quotas:update"])} />);
  await userEvent.click(screen.getByRole("button", { name: "AI 额度" }));
  expect(await screen.findByLabelText("额度（Token）")).toBeVisible();
  expect(targets).toHaveBeenCalledWith(
    expect.objectContaining({ userId: "u", action: "update" }),
    expect.any(AbortSignal),
  );
});
