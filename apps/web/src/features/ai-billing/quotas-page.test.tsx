import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { QuotasPage } from "./quotas-page";
import { billingSession, page, show } from "./test-session";

it("仅批改权限只能选本页，筛选清空，提交后展示跳过原因", async () => {
  const user = userEvent.setup(),
    quotas = vi.fn();
  const items = ["甲", "乙"].map((username) => ({
    username,
    userId: username,
    periodId: "p",
    version: 0,
    original: null,
    target: "10",
    effective: "10",
    reason: null,
  }));
  const targets = vi.fn().mockResolvedValue({ ...page, total: 2, items });
  const batchUpdate = vi.fn().mockResolvedValue({
    updated: 1,
    skipped: 1,
    items: [items[0], { ...items[1], reason: "平台上限下调" }],
  });
  const preview = vi.fn().mockResolvedValue({ allowed: 2, skipped: 0, items, previewId: "a" });
  const session = billingSession({ quotas, targets, preview, batchUpdate }, [
    "ai_quotas:batch_update",
  ]);
  show(<QuotasPage session={session} search={page} onChange={vi.fn()} />);
  const first = await screen.findByRole("checkbox", { name: "选择甲" });
  expect(quotas).not.toHaveBeenCalled();
  expect(screen.queryByText("设置额度")).toBeNull();
  await user.click(first);
  await user.type(screen.getByLabelText("成员姓名"), "乙");
  expect(first).not.toBeChecked();
  await user.click(first);
  await user.click(screen.getByRole("checkbox", { name: "选择乙" }));
  await user.click(screen.getByRole("button", { name: /批量调整/ }));
  await user.type(screen.getByLabelText("额度（Token）"), "10");
  await user.click(screen.getByRole("button", { name: "预览调整" }));
  await user.click(await screen.findByRole("button", { name: "确认批量调整" }));
  expect(await screen.findByText("平台上限下调")).toBeVisible();
  expect(batchUpdate).toHaveBeenCalledWith({ requestId: expect.any(String), previewId: "a" });
});
