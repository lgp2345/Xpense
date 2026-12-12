import { expect, it } from "vitest";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { chatOwner } from "./chat-space.js";
import { resolveToolScope, scopeNotice } from "./chat-tool-scope.js";

const auth: SessionAuthContext = {
  userId: "me",
  sessionId: "session",
  isSuperAdmin: true,
  permissions: [],
  accessScope: "organization",
  organizationId: "A",
};
it("本人和租赁范围只取自认证态，拒绝其他用户和组织", () => {
  const owner = chatOwner(auth, "organization");
  expect(resolveToolScope(auth, owner)).toMatchObject({ userId: "me", organizationId: "A" });
  expect(() => resolveToolScope({ ...auth, organizationId: "B" }, owner)).toThrow();
  expect(() => resolveToolScope({ ...auth, userId: "other" }, owner)).toThrow();
  expect(resolveToolScope(auth, chatOwner(auth, "platform")).organizationId).toBeNull();
  const none = { ...auth, accessScope: "platform", organizationId: null } as const;
  expect(resolveToolScope(none, chatOwner(none, "personal")).organizationId).toBeNull();
});
it("使用说明和定时任务不降级成即时业务操作", () => {
  expect(scopeNotice("怎么创建合同？")).toContain("使用说明");
  expect(scopeNotice("每月自动生成账单")).toContain("定时");
  expect(scopeNotice("本月有哪些账单")).toBeUndefined();
});
