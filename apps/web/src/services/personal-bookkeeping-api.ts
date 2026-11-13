import type {
  DeletePersonalEntryInput,
  PersonalEntry,
  PersonalEntryInput,
  PersonalEntryListQuery,
  PersonalEntryListResponse,
  PersonalMonthlySummary,
  PersonalMonthQuery,
  UpdatePersonalEntryInput,
} from "@xpense/shared";
import type { ApiClient } from "./api-client";
export function createPersonalBookkeepingApi(client: ApiClient) {
  return {
    list: (query: PersonalEntryListQuery, signal?: AbortSignal) =>
      client.get<PersonalEntryListResponse>(
        `/personal-entries/list?${new URLSearchParams(
          Object.entries(query)
            .filter(([, v]) => v !== undefined)
            .map(([k, v]) => [k, String(v)]),
        )}`,
        { signal },
      ),
    monthly: (query: PersonalMonthQuery, signal?: AbortSignal) =>
      client.get<PersonalMonthlySummary>(
        `/personal-statistics/monthly?month=${encodeURIComponent(query.month)}`,
        { signal },
      ),
    create: (input: PersonalEntryInput) =>
      client.post<PersonalEntry>("/personal-entries/create", input, { retry: false }),
    update: (input: UpdatePersonalEntryInput) =>
      client.post<PersonalEntry>("/personal-entries/update", input, { retry: false }),
    delete: (input: DeletePersonalEntryInput) =>
      client.post<{ id: string }>("/personal-entries/delete", input, { retry: false }),
  };
}
export type PersonalBookkeepingApi = ReturnType<typeof createPersonalBookkeepingApi>;
