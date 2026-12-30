import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { PermissionKey } from "@xpense/shared";
import type { ReactNode } from "react";
import type { WebSessionDependency } from "@/services/web-session";
import { createAuthStore } from "@/stores/auth-store";
export function billingSession(api: object, permissions: PermissionKey[] = []) {
  return { aiBillingApi: api, authStore: createAuthStore({ permissions }) } as WebSessionDependency;
}
export function show(node: ReactNode): ReturnType<typeof render> {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {node}
    </QueryClientProvider>,
  );
}
export const page = { page: 1, pageSize: 20 };
