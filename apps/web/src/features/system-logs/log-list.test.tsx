import { expect, it } from "vitest";
import { requirePlatformRouteAccess } from "@/routes/-shared/access";

it("超级管理员可在两种空间直达日志，普通账号均被拒绝", () => {
  const context = (accessScope: string, isSuperAdmin: boolean) =>
    ({
      session: {
        authStore: {
          getState: () => ({ status: "authenticated", accessScope, currentUser: { isSuperAdmin } }),
        },
      },
    }) as never;
  const location = { href: "/platform/logs/request", pathname: "/platform/logs/request" };
  expect(() => requirePlatformRouteAccess(context("organization", true), location)).not.toThrow();
  expect(() => requirePlatformRouteAccess(context("organization", false), location)).toThrow();
  expect(() => requirePlatformRouteAccess(context("platform", false), location)).toThrow();
  expect(() => requirePlatformRouteAccess(context("platform", true), location)).not.toThrow();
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

it("平台不预选组织，时间范围包含结束的完整一秒", async () => {
  const { initialFilters, timeFilters, organizationLabel } = await import("./log-filters");
  expect(initialFilters(null)).toEqual({ page: 1, pageSize: 20 });
  expect(organizationLabel({ organizationId: null, space: "platform" })).toBe("平台空间");
  expect(organizationLabel({ organizationId: null, space: null })).toBe("—");
  expect(timeFilters({ from: "2026-12-10T00:00:00", to: "2026-12-10T23:59:59" })).toEqual({
    from: new Date(2026, 11, 10).toISOString(),
    to: new Date(2026, 11, 11).toISOString(),
  });
});
