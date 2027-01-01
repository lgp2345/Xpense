import { createMemoryHistory } from "@tanstack/react-router";
import { ROUTE_DEFINITIONS, type RouteKey } from "@xpense/shared";
import { describe, expect, it, vi } from "vitest";
import { createApiClient } from "@/services/api-client";
import { createPrintApi } from "@/services/print-api";

import { createAppRouter } from "../../router";
import type { WebSessionDependency } from "../../services/web-session";
import { createAuthStore } from "../../stores/auth-store";
import { createMenuStore } from "../../stores/menu-store";

function createContractSession(): WebSessionDependency {
  return {
    printApi: createPrintApi(createApiClient({ getAccessToken: () => null })),
    systemLogsApi: {} as WebSessionDependency["systemLogsApi"],
    aiChatApi: {} as WebSessionDependency["aiChatApi"],
    aiBillingApi: {} as WebSessionDependency["aiBillingApi"],
    chatStreams: {} as WebSessionDependency["chatStreams"],
    personalBookkeepingApi: {} as WebSessionDependency["personalBookkeepingApi"],
    organizationsApi: {} as WebSessionDependency["organizationsApi"],
    authApi: {} as WebSessionDependency["authApi"],
    authStore: createAuthStore(),
    iamApi: {} as WebSessionDependency["iamApi"],
    menuStore: createMenuStore(),
    rentalBillsApi: {} as WebSessionDependency["rentalBillsApi"],
    rentalFinanceApi: {} as WebSessionDependency["rentalFinanceApi"],
    rentalApi: {} as WebSessionDependency["rentalApi"],
    restoreSession: vi.fn().mockResolvedValue(false),
  };
}

function canonicalizeRoutePath(path: string, routeId: string): string {
  return routeId.endsWith("/") && path !== "/" ? path.replace(/\/+$/, "") : path;
}

describe("generated route URL contract", () => {
  it("keeps the root path unchanged while canonicalizing non-root trailing slashes", () => {
    expect(canonicalizeRoutePath("/", "/_authenticated/(core)/")).toBe("/");
    expect(
      canonicalizeRoutePath("/rentals/properties/", "/_authenticated/(rental)/rentals/properties/"),
    ).toBe("/rentals/properties");
    expect(canonicalizeRoutePath("/rentals/contracts/$contractId/", "/$contractId")).toBe(
      "/rentals/contracts/$contractId/",
    );
  });

  it("assembles every shared route key exactly once at its declared path", () => {
    const router = createAppRouter({
      history: createMemoryHistory({ initialEntries: ["/"] }),
      session: createContractSession(),
    });
    const routes = Object.values(router.routesById).filter(
      (route): route is typeof route & { options: { staticData: { routeKey: RouteKey } } } =>
        route.options.staticData?.routeKey !== undefined,
    );
    const keys = routes.map((route) => route.options.staticData.routeKey);
    const grouped = new Map<RouteKey | string, typeof routes>();

    for (const route of routes) {
      const key = route.options.staticData.routeKey;
      grouped.set(key, [...(grouped.get(key) ?? []), route]);
    }

    expect(routes).toHaveLength(Object.keys(ROUTE_DEFINITIONS).length);
    expect(keys.filter((key) => !Object.hasOwn(ROUTE_DEFINITIONS, key))).toEqual([]);

    for (const [routeKey, definition] of Object.entries(ROUTE_DEFINITIONS)) {
      const matches = grouped.get(routeKey) ?? [];

      expect(matches, `${routeKey} route count`).toHaveLength(1);
      const route = matches[0];
      expect(
        canonicalizeRoutePath(route?.fullPath ?? "", route?.id ?? ""),
        `${routeKey} full path`,
      ).toBe(definition.path);
    }
  });

  it("builds directory index URLs without a trailing slash", () => {
    const router = createAppRouter({
      history: createMemoryHistory({ initialEntries: ["/"] }),
      session: createContractSession(),
    });

    for (const to of [
      "/rentals/properties",
      "/ai-usage",
      "/rentals/tenants",
      "/rentals/contracts",
      "/rentals/bills",
    ] as const) {
      expect(router.buildLocation({ to }).pathname).toBe(to);
    }
  });
});
