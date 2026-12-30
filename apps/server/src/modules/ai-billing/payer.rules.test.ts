import { expect, it } from "vitest";
import { resolvePayer } from "./payer.rules.js";
import { open, platform } from "./subscription.test-fixture.js";

it("组织身份下的个人聊天由组织承担", () => {
  const admin = {
    ...platform,
    accessScope: "organization" as const,
    organizationId: open.organizationId,
  };
  const user = { ...admin, isSuperAdmin: false };
  expect(resolvePayer(user, "personal").organizationId).toBe(open.organizationId);
  expect(resolvePayer(admin, "organization").organizationId).toBe(open.organizationId);
  expect(resolvePayer(platform, "personal").kind).toBe("platform");
  expect(resolvePayer(admin, "platform").kind).toBe("platform");
  expect(() => resolvePayer(platform, "organization")).toThrow();
  expect(() => resolvePayer(user, "platform")).toThrow();
  expect(() => resolvePayer({ ...platform, isSuperAdmin: false }, "personal")).toThrow();
});
