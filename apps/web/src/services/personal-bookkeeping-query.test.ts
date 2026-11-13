import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import type { PersonalBookkeepingApi } from "./personal-bookkeeping-api";
import {
  clearPersonalBookkeepingQueries,
  invalidatePersonalBookkeeping,
  personalEntryListOptions,
  personalMonthlySummaryOptions,
} from "./personal-bookkeeping-query";

it("normalizes keys and invalidates all months only for the current user", async () => {
  const api = {} as PersonalBookkeepingApi;
  const client = new QueryClient();
  expect(personalEntryListOptions(api, "a", {}).queryKey).toEqual(
    personalEntryListOptions(api, "a", { page: 1, pageSize: 20 }).queryKey,
  );
  const a = personalMonthlySummaryOptions(api, "a", "2026-10").queryKey,
    b = personalMonthlySummaryOptions(api, "b", "2026-10").queryKey;
  const summary = {
    month: "2026-10",
    currencyCode: "CNY" as const,
    incomeMinor: 0,
    expenseMinor: 0,
    refundMinor: 0,
    netExpenseMinor: 0,
    netMinor: 0,
    expenseByCategory: [],
  };
  client.setQueryData(a, summary);
  client.setQueryData(b, summary);
  await invalidatePersonalBookkeeping(client, "a");
  expect(client.getQueryState(a)?.isInvalidated).toBe(true);
  expect(client.getQueryState(b)?.isInvalidated).toBe(false);
});
it("cancels late responses and removes private cached values", async () => {
  const client = new QueryClient();
  let resolve: (v: unknown) => void = () => {};
  let signal: AbortSignal | undefined;
  const api = {
    list: vi.fn((_q, s) => {
      signal = s;
      return new Promise((r) => {
        resolve = r;
      });
    }),
  } as unknown as PersonalBookkeepingApi;
  const query = personalEntryListOptions(api, "a", {});
  const pending = client.fetchQuery(query).catch(() => {});
  clearPersonalBookkeepingQueries(client);
  expect(signal?.aborted).toBe(true);
  resolve({ items: [] });
  await pending;
  expect(client.getQueryData(query.queryKey)).toBeUndefined();
});

it("omits explicit unbounded dates from the API query", async () => {
  const api = {
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 }),
  } as unknown as PersonalBookkeepingApi;
  const client = new QueryClient();
  await client.fetchQuery(personalEntryListOptions(api, "a", { dateFrom: "", dateTo: "" }));
  expect(api.list).toHaveBeenCalledWith({ page: 1, pageSize: 20 }, expect.any(AbortSignal));
});
