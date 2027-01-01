import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AuthorizedMenuNode, PermissionKey, RouteKey } from "@xpense/shared";
import { describe, expect, it, vi } from "vitest";
import { createChatStreams } from "@/features/ai-chat/chat-streams";
import { createApiClient } from "@/services/api-client";
import { createPrintApi } from "@/services/print-api";

import { AppProviders } from "../../../components/app-providers";
import { createAppRouter } from "../../../router";
import type { IamApi } from "../../../services/iam-api";
import type { WebSessionDependency } from "../../../services/web-session";
import { createAuthStore } from "../../../stores/auth-store";
import { createMenuStore } from "../../../stores/menu-store";
import { Route as DashboardRoute } from "../(core)/index";
import { Route as AuditLogsRoute } from "./audit-logs";
import { Route as MembersRoute } from "./members";
import { Route as MenusRoute, validateMenuSearch } from "./menus";
import { Route as RolesRoute } from "./roles";
import { Route as SessionsRoute } from "./sessions";

const expected = {
  Dashboard: "/",
  Members: "/members",
  Roles: "/roles",
  Sessions: "/sessions",
  AuditLogs: "/audit-logs",
  Menus: "/menus",
} as const;

const permissions: PermissionKey[] = [
  "dashboard:read",
  "members:read",
  "members:create",
  "roles:read",
  "roles:update",
  "roles:permissions:update",
  "sessions:read",
  "sessions:revoke",
  "audit_logs:read",
  "menus:read",
  "menus:create",
  "menus:update",
  "menus:delete",
];

function authorizedMenu(routeKey: RouteKey, id: number): AuthorizedMenuNode {
  return {
    id,
    parentId: null,
    type: "menu",
    name: routeKey,
    sortOrder: id,
    icon: null,
    isVisible: true,
    routeKey,
    path: expected[routeKey as keyof typeof expected] ?? `/${routeKey.toLowerCase()}`,
    url: null,
    permissionCode: null,
    isExternal: false,
    keepAlive: false,
    children: [],
  } as unknown as AuthorizedMenuNode;
}

function createSession(overrides: Partial<WebSessionDependency> = {}): WebSessionDependency {
  const menus = Object.keys(expected).map((routeKey, index) =>
    authorizedMenu(routeKey as RouteKey, index + 1),
  );
  const menuStore = createMenuStore();
  menuStore.setState({
    organizationId: "org-1",
    status: "ready",
    tree: menus,
    byRouteKey: Object.fromEntries(menus.map((menu) => [menu.routeKey, menu])),
    error: null,
  });
  return {
    printApi: createPrintApi(createApiClient({ getAccessToken: () => null })),
    systemLogsApi: {} as WebSessionDependency["systemLogsApi"],
    aiChatApi: {} as WebSessionDependency["aiChatApi"],
    aiBillingApi: {} as WebSessionDependency["aiBillingApi"],
    chatStreams: createChatStreams(),
    personalBookkeepingApi: {} as WebSessionDependency["personalBookkeepingApi"],
    organizationsApi: {} as WebSessionDependency["organizationsApi"],
    authApi: {
      listOrganizations: vi.fn().mockResolvedValue([]),
      listSessions: vi.fn().mockResolvedValue([]),
      revokeAllSessions: vi.fn().mockResolvedValue(undefined),
      revokeSession: vi.fn().mockResolvedValue(undefined),
    } as unknown as WebSessionDependency["authApi"],
    authStore: createAuthStore({
      accessToken: "access-token",
      currentUser: {
        initialPasswordUnchanged: true,
        id: "user-1",
        email: "owner@example.com",
        phone: null,
        isSuperAdmin: false,
        status: "active",
      },
      currentOrganization: {
        status: "active",
        baseCurrency: "CNY",
        timezone: "Asia/Shanghai",
        id: "org-1",
        name: "个人账本",
      },
      role: { id: "role-1", key: "owner", name: "所有者" },
      permissions,
      session: { id: "session-1", clientType: "web_pc" },
      status: "authenticated",
    }),
    iamApi: {
      listMembers: vi.fn().mockResolvedValue([]),
      listRoles: vi.fn().mockResolvedValue([]),
      getPermissionTree: vi.fn().mockResolvedValue([]),
      listAuditLogs: vi.fn().mockResolvedValue([]),
      addMenu: vi.fn().mockResolvedValue(undefined),
      deleteMenu: vi.fn().mockResolvedValue(undefined),
      editMenu: vi.fn().mockResolvedValue(undefined),
      editMenuOrder: vi.fn().mockResolvedValue(undefined),
      getMenuConfiguration: vi.fn().mockResolvedValue([]),
      getAuthorizedMenus: vi.fn().mockResolvedValue(menus),
    } as unknown as IamApi,
    menuStore,
    rentalBillsApi: {} as WebSessionDependency["rentalBillsApi"],
    rentalFinanceApi: {} as WebSessionDependency["rentalFinanceApi"],
    rentalApi: {} as WebSessionDependency["rentalApi"],
    restoreSession: vi.fn().mockResolvedValue(true),
    ...overrides,
  };
}

function renderRoute(path: string, session = createSession()) {
  const router = createAppRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    session,
  });
  render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, session };
}

describe("Dashboard and IAM file routes", () => {
  it("maps every migrated route to its exact URL", () => {
    expect((DashboardRoute.options as { path?: string }).path).toBe(expected.Dashboard);
    expect((MembersRoute.options as { path?: string }).path).toBe(expected.Members);
    expect((RolesRoute.options as { path?: string }).path).toBe(expected.Roles);
    expect((SessionsRoute.options as { path?: string }).path).toBe(expected.Sessions);
    expect((AuditLogsRoute.options as { path?: string }).path).toBe(expected.AuditLogs);
    expect((MenusRoute.options as { path?: string }).path).toBe(expected.Menus);
  });

  it("renders the authenticated home route", async () => {
    renderRoute("/");

    expect(await screen.findByRole("heading", { name: "仪表盘" })).toBeInTheDocument();
  });

  it("renders Members with the injected IAM API and permissions", async () => {
    const { session } = renderRoute("/members");

    expect(await screen.findByRole("heading", { name: "成员管理" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新增成员" })).toBeInTheDocument();
    await waitFor(() => expect(session.iamApi.listMembers).toHaveBeenCalledOnce());
  });

  it.each([
    "/members",
    "/roles",
    "/sessions",
  ])("%s 在空列表也能重新查询和重置，每次只刷新一次", async (path) => {
    const user = userEvent.setup();
    const { session } = renderRoute(path);
    const requests =
      path === "/members"
        ? [session.iamApi.listMembers, session.iamApi.listRoles]
        : path === "/roles"
          ? [session.iamApi.listRoles, session.iamApi.getPermissionTree]
          : [session.authApi.listSessions];
    const search = await screen.findByRole("button", { name: "查询" });
    for (const request of requests) expect(request).toHaveBeenCalledTimes(1);
    await user.click(search);
    const reset = screen.getByRole("button", { name: "重置" });
    await waitFor(() => expect(reset).toBeEnabled());
    for (const request of requests) expect(request).toHaveBeenCalledTimes(2);
    await user.click(reset);
    await waitFor(() => expect(search).toBeEnabled());
    for (const request of requests) expect(request).toHaveBeenCalledTimes(3);
  });

  it("restores a valid audit page size from the URL and rejects out-of-range sizes", async () => {
    const { validateAuditLogSearch } = await import("./audit-logs");
    expect(validateAuditLogSearch({ page: "2", pageSize: "20" })).toMatchObject({
      page: 2,
      pageSize: 20,
    });
    for (const pageSize of [0, -1, 101, "bad", 1.5]) {
      expect(validateAuditLogSearch({ pageSize }).pageSize).toBeUndefined();
    }
  });

  it("validates AuditLogs search and replaces the URL only after submitting filters", async () => {
    const user = userEvent.setup();
    await import("@/features/audit/audit-logs-page");
    const { router, session } = renderRoute("/audit-logs?page=2");

    expect(await screen.findByRole("heading", { name: "审计日志" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("操作"), "role.created");
    expect(router.state.location.search).toEqual({ page: 2 });
    await user.click(screen.getByRole("button", { name: "查询" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/audit-logs");
      expect(router.state.location.search).toMatchObject({ action: "role.created" });
    });
    expect(session.iamApi.listAuditLogs).toHaveBeenCalled();
  });

  it("renders Menus and refreshes authorized menus for the current organization", async () => {
    const user = userEvent.setup();
    const session = createSession();
    const getAuthorizedMenus = vi.fn().mockResolvedValue([authorizedMenu("Menus", 1)]);
    session.iamApi.getAuthorizedMenus = getAuthorizedMenus;
    session.iamApi.getMenuConfiguration = vi.fn().mockResolvedValue([]);
    const { router } = renderRoute("/menus", session);

    expect(await screen.findByRole("heading", { name: "菜单管理" })).toBeInTheDocument();
    expect(session.iamApi.getMenuConfiguration).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: "新增根节点" }));
    await user.type(screen.getByRole("textbox", { name: "名称" }), "配置中心");
    await user.click(screen.getByRole("button", { name: "创建节点" }));

    await waitFor(() => expect(getAuthorizedMenus).toHaveBeenCalledOnce());
    expect(session.menuStore.getState()).toMatchObject({
      organizationId: "org-1",
      status: "ready",
    });
    expect(router.state.location.pathname).toBe("/menus");
  });

  it("restores menu filters from the URL, updates them on submit and clears them on reset", async () => {
    const user = userEvent.setup();
    const { router, session } = renderRoute(
      "/menus?name=成员&destination=Members&permission=members:read",
    );
    const name = await screen.findByRole("textbox", { name: "菜单名称" });
    expect(session.iamApi.getMenuConfiguration).toHaveBeenCalledTimes(1);
    expect(name).toHaveValue("成员");
    expect(screen.getByRole("textbox", { name: "路由或外链" })).toHaveValue("Members");
    expect(screen.getByRole("textbox", { name: "权限标识" })).toHaveValue("members:read");
    await user.clear(name);
    await user.type(name, "菜单");
    await user.click(screen.getByRole("button", { name: "查询" }));
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({
        name: "菜单",
        destination: "Members",
        permission: "members:read",
      }),
    );
    expect(session.iamApi.getMenuConfiguration).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "查询" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "重置" })).toBeEnabled());
    expect(session.iamApi.getMenuConfiguration).toHaveBeenCalledTimes(3);
    await user.click(screen.getByRole("button", { name: "重置" }));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(session.iamApi.getMenuConfiguration).toHaveBeenCalledTimes(4);
    expect(screen.getByRole("textbox", { name: "菜单名称" })).toHaveValue("");
  });

  it("ignores non-string menu filters in URL search", () => {
    expect(validateMenuSearch({ name: 1, destination: [], permission: {} })).toEqual({});
  });
});
