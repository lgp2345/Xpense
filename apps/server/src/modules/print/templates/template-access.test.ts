import { ForbiddenException } from "@nestjs/common";
import { expect, it } from "vitest";
import type { SessionAuthContext } from "../../../common/auth/session-auth-context.js";
import { organizationScope, platformScope } from "./template-access.js";

const org: SessionAuthContext = {
  accessScope: "organization",
  organizationId: "org",
  userId: "user",
  sessionId: "session",
  isSuperAdmin: true,
  permissions: ["print_templates:read", "print_templates:update"],
};

it("超级管理员在组织内管理系统模板不携带组织范围", () => {
  expect(platformScope(org)).toMatchObject({
    space: "platform",
    organizationId: null,
    actorUserId: org.userId,
  });
  expect(organizationScope(org)).toMatchObject({
    space: "organization",
    organizationId: org.organizationId,
  });
});

it("组织的模板权限不能授予系统模板管理权", () => {
  expect(() => platformScope({ ...org, isSuperAdmin: false })).toThrow(ForbiddenException);
});
