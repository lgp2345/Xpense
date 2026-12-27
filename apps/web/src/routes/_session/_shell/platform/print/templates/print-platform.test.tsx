import { expect, it } from "vitest";
import { requirePlatformPrintAccess } from "@/features/print/print-route";
import type { WebSessionDependency } from "@/services/web-session";

it("平台打印在平台和组织空间均仅允许超级管理员", () => {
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
  expect(() => check("organization", true)).not.toThrow();
  expect(() => check("organization", false)).toThrow();
  expect(() => check("platform", false)).toThrow();
  expect(() => check("platform", true)).not.toThrow();
});
