import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";
import { createAuthStore } from "@/stores/auth-store";
import { billingIdentity, billingKey, clearBillingQueries } from "./ai-billing-query";

it("切组织、撤权和重新登录不能复用旧用量或在途请求", async () => {
  const client = new QueryClient();
  const scope = { identity: "session-a", space: "organization" as const };
  const key = billingKey(scope, "me", { periodId: "p" });
  expect(key).not.toEqual(billingKey({ ...scope, space: "platform" }, "me", { periodId: "p" }));
  expect(key).not.toEqual(billingKey(scope, "me", {}));
  const store = createAuthStore();
  const state = store.getState();
  const identity = billingIdentity(state);
  expect(identity).not.toBe(billingIdentity({ ...state, permissions: ["ai_usage:read"] }));
  expect(identity).not.toBe(
    billingIdentity({
      ...state,
      currentOrganization: { id: "other" } as NonNullable<typeof state.currentOrganization>,
    }),
  );
  let oldSignal: AbortSignal | undefined;
  const slow = client
    .fetchQuery({
      queryKey: key,
      queryFn: ({ signal }) => {
        oldSignal = signal;
        return new Promise(() => {});
      },
    })
    .catch(() => undefined);
  const newKey = billingKey({ ...scope, identity: "session-b" }, "me", { periodId: "p" });
  client.setQueryData(newKey, "乙");
  clearBillingQueries(client, scope.identity);
  expect(oldSignal?.aborted).toBe(true);
  await slow;
  expect(client.getQueryData(key)).toBeUndefined();
  expect(client.getQueryData(newKey)).toBe("乙");
});
