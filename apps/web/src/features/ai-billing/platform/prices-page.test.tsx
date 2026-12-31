import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { billingSession, page, show } from "../test-session";
import { priceInput } from "./price-version-form";
import { PricesPage } from "./prices-page";

it("零价有效，跨周日午夜冲突和空价无效", () => {
  const rates = { rateHit: "0", rateMiss: "0.1", rateOutput: "2" };
  const data = {
    ...rates,
    provider: "provider",
    model: "model",
    timeZone: "Asia/Shanghai",
    effectiveAt: "2026-01-01T00:00:00+08:00",
    windows: [],
  };
  expect(priceInput.parse(data).rateHit).toBe("0");
  expect(priceInput.safeParse({ ...data, rateHit: "" }).success).toBe(false);
  expect(
    priceInput.safeParse({
      ...data,
      windows: [
        { ...rates, weekday: 7, start: "23:00", end: "02:00" },
        { ...rates, weekday: 1, start: "01:00", end: "03:00" },
      ],
    }).success,
  ).toBe(false);
});
it("历史版本只读", async () => {
  const session = billingSession({
    prices: async () => ({
      ...page,
      total: 1,
      items: [
        {
          provider: "p",
          model: "m",
          windows: [],
          status: "historical",
          effectiveAt: "2026-01-01T00:00:00Z",
        },
      ],
    }),
  });
  show(<PricesPage session={session} search={page} onChange={vi.fn()} />);
  expect(await screen.findByText("历史")).toBeVisible();
  expect(screen.queryByText("编辑")).toBeNull();
});
