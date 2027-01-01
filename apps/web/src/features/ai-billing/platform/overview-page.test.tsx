import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { billingSession, page, show } from "../test-session";
import { OverviewPage } from "./overview-page";

it("经营数据展示毛利、未知成本提示及平台自用", async () => {
  const overview = vi.fn().mockResolvedValue({
    revenue: "100.00",
    platformCost: "2.00",
    platformTokens: "2",
    tokens: "3",
    margin: "83.00",
    marginRate: null,
    pendingCount: 1,
    unavailableCount: 1,
  });
  show(<OverviewPage session={billingSession({ overview })} search={page} onChange={vi.fn()} />);
  expect(await screen.findByText("83.00")).toBeVisible();
  expect(screen.getByText("2.00")).toBeVisible();
  expect(screen.getByText(/成本尚不完整/)).toBeVisible();
  expect(overview).toHaveBeenCalledWith({}, expect.anything());
});
