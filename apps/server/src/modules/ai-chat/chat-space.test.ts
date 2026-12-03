import { expect, it } from "vitest";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { chatOwner } from "./chat-space.js";

const ctx: SessionAuthContext = {
  userId: "u",
  sessionId: "s",
  isSuperAdmin: true,
  permissions: [],
  accessScope: "organization",
  organizationId: "org",
};
it("isolates personal, organization and platform workspaces for the same admin", () => {
  expect(chatOwner(ctx, "platform")).toEqual({
    userId: "u",
    organizationId: null,
    space: "platform",
  });
  expect(chatOwner(ctx, "personal")).toEqual({
    userId: "u",
    organizationId: null,
    space: "personal",
  });
  expect(chatOwner(ctx, "organization").organizationId).toBe("org");
  expect(() =>
    chatOwner({ ...ctx, accessScope: "platform", organizationId: null }, "organization"),
  ).toThrow();
  expect(() => chatOwner({ ...ctx, isSuperAdmin: false }, "platform")).toThrow();
});
