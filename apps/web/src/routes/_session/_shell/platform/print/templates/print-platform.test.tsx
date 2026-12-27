import { expect, it } from "vitest";
import { requirePlatformPrintAccess } from "@/features/print/print-route";
import type { WebSessionDependency } from "@/services/web-session";

it("平台打印拒绝组织空间超级管理员和平台普通用户", () => {
  const check = (accessScope: string, isSuperAdmin: boolean) =>
    requirePlatformPrintAccess(
      {
        session: {
          authStore: {
            getState: () => ({
              status: "authenticated",
              accessScope,
              currentUser: { isSuperAdmin },
            }),
          },
        } as unknown as WebSessionDependency,
      },
      { href: "/platform/print/templates", pathname: "/platform/print/templates" },
    );
  expect(() => check("organization", true)).toThrow();
  expect(() => check("platform", false)).toThrow();
  expect(() => check("platform", true)).not.toThrow();
});
