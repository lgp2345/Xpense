import { screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { Subscription } from "@/services/ai-billing-types";
import { ServiceActions } from "../ai-billing/platform/service-actions";
import { billingSession, show } from "../ai-billing/test-session";

it.each([
  ["unopened", "开通"],
  ["active", "暂停"],
  ["expired", "续费"],
  ["paused", "恢复"],
])("%s 的组织可操作 %s", (status, action) => {
  show(
    <ServiceActions
      session={billingSession({})}
      row={{ status, organizationId: "u" } as Subscription}
    />,
  );
  expect(screen.getByRole("button", { name: action })).toBeVisible();
});
