import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { billingSession, page, show } from "../test-session";
import { PlatformUsagePage } from "./usage-page";

it("组织和平台自用分列，查看调用保留日期与归属", async () => {
  const reports = vi.fn().mockResolvedValue({
    ...page,
    total: 2,
    items: [
      {
        organizationName: "甲",
        organizationId: "a",
        tokens: "100",
        margin: "85.00",
        marginRate: null,
      },
      { organizationId: null, tokens: "0", margin: "-2.00", marginRate: null },
    ],
  });
  show(
    <PlatformUsagePage
      session={billingSession({ reports })}
      search={{ ...page, from: "2026-01-01" }}
      onChange={vi.fn()}
    />,
  );
  expect(await screen.findByText("85.00")).toBeVisible();
  const links = screen.getAllByRole("link", { name: "查看调用" });
  expect(links[0]?.getAttribute("href")).toContain("organizationId=a");
  expect(links[1]?.getAttribute("href")).toContain("scope=platform");
  expect(links[1]?.getAttribute("href")).toContain("from=2026-01-01");
});
