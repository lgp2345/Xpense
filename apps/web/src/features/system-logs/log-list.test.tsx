import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { createStore } from "zustand";
import { requirePlatformRouteAccess } from "@/routes/-shared/access";
import { LogPage } from "./log-list";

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

it.each([
  "ai",
  "sql",
  "http",
  "request",
  "error",
] as const)("重复查询 %s 显示新增记录，进行中禁止重复提交", async (category) => {
  const authStore = createStore(() => ({
    status: "authenticated",
    currentUser: { id: "admin", isSuperAdmin: true },
    accessScope: "organization",
    currentOrganization: { id: "org", name: "Xpense-local" },
  }));
  const next = Promise.withResolvers<unknown>();
  const list = vi
    .fn()
    .mockResolvedValueOnce({ items: [], total: 0 })
    .mockReturnValueOnce(next.promise);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { staleTime: 30000 } } })}
    >
      <LogPage category={category} session={{ authStore, systemLogsApi: { list } } as never} />
    </QueryClientProvider>,
  );
  await screen.findByText(/没有匹配的/);
  const button = screen.getByRole("button", { name: "查询" });
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeDisabled());
  fireEvent.click(button);
  expect(list).toHaveBeenCalledTimes(2);
  expect(list.mock.calls[1]?.[0]).toEqual({
    category,
    page: 1,
    pageSize: 20,
    organizationId: "org",
  });
  next.resolve({
    items: [
      {
        id: "log",
        model: "最新模型",
        startedAt: "2026-12-12T07:00:00Z",
        traceId: "trace",
        durationMs: 50,
      },
    ],
    total: 1,
  });
  expect(await screen.findByText("最新模型")).toBeVisible();
  expect(button).toBeEnabled();
});
