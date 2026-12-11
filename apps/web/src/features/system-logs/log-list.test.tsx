import { expect, it } from "vitest";
import { requireLogAccess } from "./log-list";

it("切换到组织后禁止直达平台日志", () => {
  const context = (accessScope: string, isSuperAdmin: boolean) =>
    ({
      session: {
        authStore: {
          getState: () => ({ status: "authenticated", accessScope, currentUser: { isSuperAdmin } }),
        },
      },
    }) as never;
  const location = { href: "/platform/logs/requests", pathname: "/platform/logs/requests" };
  expect(() => requireLogAccess(context("organization", true), location)).toThrow();
  expect(() => requireLogAccess(context("platform", false), location)).toThrow();
  expect(() => requireLogAccess(context("platform", true), location)).not.toThrow();
});

it("SQL 页面使用独立分类，慢查询筛选和详情编号传给平台接口", async () => {
  const { createSystemLogsApi } = await import("@/services/system-logs-api");
  const urls: string[] = [];
  const api = createSystemLogsApi({ get: (url: string) => urls.push(url) } as never);
  const signal = new AbortController().signal;
  await api.list({ category: "sql", slow: true, page: 1, pageSize: 20 }, signal);
  await api.detail("test", signal);
  expect(urls).toEqual([
    "/platform/logs/list?category=sql&slow=true&page=1&pageSize=20",
    "/platform/logs/detail?id=test",
  ]);
});
