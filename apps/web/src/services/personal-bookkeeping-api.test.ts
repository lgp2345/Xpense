import { expect, it, vi } from "vitest";
import { createPersonalBookkeepingApi } from "./personal-bookkeeping-api";

it("encodes private queries, forwards cancellation and disables write retries", async () => {
  const client = { get: vi.fn().mockResolvedValue({}), post: vi.fn().mockResolvedValue({}) };
  const api = createPersonalBookkeepingApi(client as never);
  const signal = new AbortController().signal;
  await api.list({ page: 2, kind: "refund", originalEntryId: "abc" }, signal);
  expect(client.get).toHaveBeenCalledWith(
    "/personal-entries/list?page=2&kind=refund&originalEntryId=abc",
    { signal },
  );
  await api.delete({ id: "a" });
  expect(client.post).toHaveBeenCalledWith(
    "/personal-entries/delete",
    { id: "a" },
    { retry: false },
  );
});
