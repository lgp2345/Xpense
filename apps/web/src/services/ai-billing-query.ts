import type { QueryClient } from "@tanstack/react-query";
import type { ChatSpace } from "@xpense/shared";
import type { AuthStoreState } from "@/stores/auth-store";

export type BillingQueryScope = { identity: string; space: ChatSpace };
export function billingIdentity(state: AuthStoreState) {
  return JSON.stringify([
    state.session?.id,
    state.currentUser?.id,
    state.currentOrganization?.id,
    state.accessScope,
    state.currentUser?.isSuperAdmin,
    state.role?.key,
    state.permissions.toSorted(),
  ]);
}
export function billingKey(scope: BillingQueryScope, resource: string, filters: object = {}) {
  return ["ai-billing", scope.identity, resource, scope.space, filters] as const;
}
export function clearBillingQueries(client: QueryClient, identity?: string) {
  const queryKey = identity ? ["ai-billing", identity] : ["ai-billing"];
  void client.cancelQueries({ queryKey });
  client.removeQueries({ queryKey });
}
const affected = {
  quota: ["quotas", "targets", "targets-update", "targets-batch_update", "me", "usage"],
  purchase: [
    "subscriptions",
    "subscription",
    "payments",
    "payment",
    "overview",
    "reports",
    "me",
    "periods",
    "usage",
    "quotas",
    "targets",
    "targets-update",
    "targets-batch_update",
  ],
  service: ["subscriptions", "subscription", "me", "usage", "quotas", "targets"],
  payment: [
    "payments",
    "payment",
    "subscriptions",
    "subscription",
    "overview",
    "reports",
    "me",
    "usage",
    "periods",
  ],
  price: ["prices"],
  cost: ["calls", "overview", "reports", "me", "conversations", "usage", "usageDetails", "quotas"],
  retention: ["retention"],
  chat: [
    "me",
    "conversations",
    "periods",
    "usage",
    "usageDetails",
    "quotas",
    "calls",
    "overview",
    "reports",
  ],
};
export function refreshBilling(
  client: QueryClient,
  identity: string,
  action: keyof typeof affected,
) {
  return client.invalidateQueries({
    queryKey: ["ai-billing", identity],
    predicate: (query) => affected[action].includes(String(query.queryKey[2])),
  });
}
