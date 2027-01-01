import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AuthorizedMenuNode, CurrentUserResponse } from "@xpense/shared";
import { describe, expect, it, vi } from "vitest";
import { AppProviders } from "@/components/app-providers";
import { SidebarProvider } from "@/components/ui/sidebar";
import { createWebSession } from "@/services/web-session";
import { createAuthStore } from "@/stores/auth-store";
import { AppSidebar } from "./app-sidebar";
import { Header } from "./header";

const organization = {
  id: "org-1",
  name: "个人账本",
  baseCurrency: "CNY",
  timezone: "Asia/Shanghai",
  status: "active" as const,
};
const organizationContext: CurrentUserResponse = {
  accessScope: "organization",
  user: {
    id: "user-1",
    email: "owner@example.com",
    phone: null,
    isSuperAdmin: true,
    status: "active",
    initialPasswordUnchanged: false,
  },
  organization,
  role: null,
  permissions: [],
  session: { id: "session-1", clientType: "web_pc" },
};
const businessMenu: AuthorizedMenuNode = {
  id: 1,
  parentId: null,
  type: "menu",
  name: "房产管理",
  sortOrder: 0,
  icon: "ReceiptText",
  isVisible: true,
  routeKey: "RentalProperties",
  path: "/rentals/properties",
  url: null,
  permissionCode: "rental_properties:read",
  isExternal: false,
  keepAlive: false,
  children: [],
};

async function setup(context = organizationContext) {
  const store = createAuthStore({ accessToken: "test-access" });
  const session = createWebSession({ authStore: store });
  const listOrganizations = vi
    .spyOn(session.authApi, "listOrganizations")
    .mockResolvedValue([{ id: organization.id, name: organization.name, status: "active" }]);
  vi.spyOn(session.iamApi, "getAuthorizedMenus").mockResolvedValue([businessMenu]);
  store.getState().setCurrentUserContext(context);
  if (context.organization) {
    await session.menuStore
      .getState()
      .loadMenusForOrganization(context.organization.id, session.iamApi.getAuthorizedMenus);
  }
  const root = createRootRoute({
    component: () => (
      <SidebarProvider>
        <AppSidebar session={session} />
        <Header session={session} />
        <Outlet />
      </SidebarProvider>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren(
      ["/", "/rentals/properties", "/platform/organizations", "/system/menu-reset"].map((path) =>
        createRoute({ getParentRoute: () => root, path, component: () => <p>页面内容</p> }),
      ),
    ),
    history: createMemoryHistory({
      initialEntries: [
        context.accessScope === "platform" ? "/platform/organizations" : "/rentals/properties",
      ],
    }),
  });
  function show() {
    render(
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>,
    );
  }
  return { store, session, router, listOrganizations, show };
}

describe("统一侧栏导航", () => {
  it("超级管理员从组织菜单末尾进入平台页面并保留当前组织", async () => {
    const h = await setup();
    h.show();
    const properties = await screen.findByRole("link", { name: "房产管理" });
    for (const name of [
      "接口日志",
      "第三方日志",
      "AI 调用日志",
      "SQL 日志",
      "异常日志",
      "操作日志",
    ])
      expect(screen.getByRole("link", { name })).toBeVisible();
    expect(screen.getByRole("link", { name: "打印管理" })).toHaveAttribute(
      "href",
      "/platform/print/templates?page=1&pageSize=20",
    );
    expect(screen.getByRole("link", { name: "订阅管理" })).toBeVisible();
    expect(
      screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("href")?.startsWith("/platform/ai/"))
        .map((link) => link.textContent),
    ).toEqual(["运营概览", "订阅管理", "用量管理", "调用明细", "收费记录", "模型价格"]);
    const organizations = screen.getByRole("link", { name: "组织管理" });
    const reset = screen.getByRole("link", { name: "菜单恢复" });
    expect(
      properties.compareDocumentPosition(organizations) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
    expect(
      organizations.compareDocumentPosition(reset) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
    expect(screen.queryByRole("button", { name: "返回平台" })).not.toBeInTheDocument();

    await userEvent.click(organizations);
    await waitFor(() => expect(h.router.state.location.pathname).toBe("/platform/organizations"));
    expect(organizations).toHaveAttribute("data-active", "true");
    expect(h.store.getState()).toMatchObject({
      accessScope: "organization",
      currentOrganization: organization,
    });
    expect(screen.getByRole("link", { name: "房产管理" })).toBeVisible();

    await userEvent.click(reset);
    await waitFor(() => expect(h.router.state.location.pathname).toBe("/system/menu-reset"));
    expect(reset).toHaveAttribute("data-active", "true");
    expect(organizations).toHaveAttribute("data-active", "false");
  });

  it("普通成员不显示平台管理菜单", async () => {
    const h = await setup({
      ...organizationContext,
      user: { ...organizationContext.user, isSuperAdmin: false },
    });
    h.show();
    expect(await screen.findByRole("link", { name: "房产管理" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "打印管理" })).toBeNull();
    expect(screen.queryByText("日志管理")).not.toBeInTheDocument();
    expect(screen.queryByText("AI 服务管理")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "组织管理" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "菜单恢复" })).not.toBeInTheDocument();
  });

  it("平台页通过与组织页相同的切换器选择组织并进入工作区", async () => {
    const h = await setup({
      ...organizationContext,
      accessScope: "platform",
      organization: null,
      role: null,
    });
    vi.spyOn(h.session.authApi, "switchOrganization").mockResolvedValue({
      accessToken: "organization-access",
    });
    vi.spyOn(h.session.authApi, "getCurrentUser").mockResolvedValue(organizationContext);
    h.show();
    expect(await screen.findByRole("link", { name: "打印管理" })).toHaveAttribute(
      "href",
      expect.stringContaining("/platform/print/templates"),
    );
    expect(screen.getByText("平台管理").closest('[data-slot="sidebar-group"]')).toContainElement(
      screen.getByRole("link", { name: "打印管理" }),
    );
    expect(screen.getAllByText("打印管理")).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "打印模板" })).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: /未选择组织/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: organization.name }));
    await waitFor(() => expect(h.router.state.location.pathname).toBe("/"));
    expect(h.store.getState()).toMatchObject({
      accessScope: "organization",
      currentOrganization: organization,
    });
    expect(await screen.findByRole("link", { name: "房产管理" })).toBeVisible();
  });

  it("平台页加载组织失败时可重试", async () => {
    const h = await setup({
      ...organizationContext,
      accessScope: "platform",
      organization: null,
      role: null,
    });
    h.listOrganizations.mockRejectedValueOnce(new Error("offline"));
    h.show();
    expect(await screen.findByRole("link", { name: "打印管理" })).toHaveAttribute(
      "href",
      expect.stringContaining("/platform/print/templates"),
    );
    await userEvent.click(await screen.findByRole("button", { name: /未选择组织/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "重试加载组织" }));
    await userEvent.click(screen.getByRole("button", { name: /未选择组织/ }));
    expect(await screen.findByRole("menuitem", { name: organization.name })).toBeVisible();
  });
});
