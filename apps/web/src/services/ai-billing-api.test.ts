import { expect, it, vi } from "vitest";
import { createAiBillingApi } from "./ai-billing-api";
import type { ApiClient } from "./api-client";

it("向本人接口传递空间和取消信号，不提交组织主体", async () => {
  const get = vi.fn(),
    post = vi.fn();
  const api = createAiBillingApi({ get, post } as unknown as ApiClient);
  const signal = new AbortController().signal;
  await api.me({ scope: "personal", periodId: "a b" }, signal);
  expect(get).toHaveBeenCalledWith("/ai-usage/me?scope=personal&periodId=a+b", { signal });
  const input = { requestId: "r", months: 12, expectedVersion: 0 };
  await api.updateRetention(input);
  expect(post).toHaveBeenCalledWith("/platform/ai-retention/update", input);
});
