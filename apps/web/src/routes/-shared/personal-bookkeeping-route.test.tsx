import { createMemoryHistory } from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { normalizePersonalBookkeepingSearch } from "@/features/personal-bookkeeping/personal-bookkeeping-search";
import { createAppRouter } from "@/router";
import { createWebSession } from "@/services/web-session";
import { createAuthStore } from "@/stores/auth-store";

it.each([
  false,
  true,
])("allows personal route without organization menus, admin=%s", async (isSuperAdmin) => {
  const authStore = createAuthStore({
    accessToken: "test",
    status: "authenticated",
    currentUser: {
      id: "a",
      email: null,
      phone: null,
      isSuperAdmin,
      status: "active",
      initialPasswordUnchanged: false,
    },
  });
  const session = createWebSession({ authStore });
  const resolve = vi.spyOn(session.iamApi, "resolveMenuRoute");
  const router = createAppRouter({
    session,
    history: createMemoryHistory({ initialEntries: ["/personal/bookkeeping"] }),
  });
  await router.load();
  expect(router.state.location.pathname).toBe("/personal/bookkeeping");
  expect(resolve).not.toHaveBeenCalled();
});
it("redirects unauthenticated users to login", async () => {
  const session = createWebSession({ authStore: createAuthStore() });
  const router = createAppRouter({
    session,
    history: createMemoryHistory({ initialEntries: ["/personal/bookkeeping"] }),
  });
  await router.load();
  expect(router.state.location.pathname).toBe("/login");
});

it("preserves unbounded date filters through navigation and reload", async () => {
  const authStore = createAuthStore({
    accessToken: "test",
    status: "authenticated",
    currentUser: {
      id: "a",
      email: null,
      phone: null,
      isSuperAdmin: false,
      status: "active",
      initialPasswordUnchanged: false,
    },
  });
  const session = createWebSession({ authStore });
  const router = createAppRouter({
    session,
    history: createMemoryHistory({ initialEntries: ["/personal/bookkeeping"] }),
  });
  await router.load();
  await router.navigate({
    to: "/personal/bookkeeping",
    search: normalizePersonalBookkeepingSearch({ dateFrom: "", dateTo: "" }),
  });
  const reloaded = createAppRouter({
    session,
    history: createMemoryHistory({ initialEntries: [router.state.location.href] }),
  });
  await reloaded.load();
  expect(reloaded.state.location.search).toMatchObject({ dateFrom: "", dateTo: "" });
});
