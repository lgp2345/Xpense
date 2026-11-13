import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type { PersonalEntryListQuery } from "@xpense/shared";
import type { PersonalBookkeepingApi } from "./personal-bookkeeping-api";
export function personalEntryListOptions(
  api: PersonalBookkeepingApi,
  userId: string,
  query: PersonalEntryListQuery,
) {
  const normalized = {
    ...Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined && v !== "")),
    page: query.page ?? 1,
    pageSize: query.pageSize ?? 20,
  };
  return queryOptions({
    queryKey: ["personal-bookkeeping", userId, "entries", normalized],
    queryFn: ({ signal }) => api.list(normalized, signal),
    enabled: !!userId,
  });
}
export function personalMonthlySummaryOptions(
  api: PersonalBookkeepingApi,
  userId: string,
  month: string,
) {
  return queryOptions({
    queryKey: ["personal-bookkeeping", userId, "monthly", month],
    queryFn: ({ signal }) => api.monthly({ month }, signal),
    enabled: !!userId,
  });
}
export async function invalidatePersonalBookkeeping(
  client: QueryClient,
  userId: string,
): Promise<void> {
  await client.invalidateQueries({ queryKey: ["personal-bookkeeping", userId] });
}
export function clearPersonalBookkeepingQueries(client: QueryClient): void {
  void client.cancelQueries({ queryKey: ["personal-bookkeeping"] });
  client.removeQueries({ queryKey: ["personal-bookkeeping"] });
}
