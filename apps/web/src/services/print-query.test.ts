import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";
import {
  clearPrintQueries,
  invalidatePrintQueries,
  printContextKey,
  printKeys,
} from "./print-query";

it("分会话、空间、组织和筛选缓存，仅清理对应范围", async () => {
  const client = new QueryClient();
  const a = printContextKey("s", "organization", "a");
  const b = printContextKey("s", "organization", "b");
  const q = { page: 1, pageSize: 20 };
  const first = printKeys.list(a, q);
  expect(first).not.toEqual(printKeys.list(a, { ...q, page: 2 }));
  expect(a).not.toBe(printContextKey("other", "organization", "a"));
  expect(a).not.toBe(printContextKey("s", "platform", null));
  client.setQueryData(first, 1);
  client.setQueryData(printKeys.detail(a, "id"), 2);
  client.setQueryData(printKeys.list(b, q), 3);
  await invalidatePrintQueries(client, a);
  expect(client.getQueryState(first)?.isInvalidated).toBe(true);
  expect(client.getQueryState(printKeys.detail(a, "id"))?.isInvalidated).toBe(true);
  expect(client.getQueryState(printKeys.list(b, q))?.isInvalidated).toBe(false);
  clearPrintQueries(client, a);
  expect(client.getQueryData(first)).toBeUndefined();
  expect(client.getQueryData(printKeys.list(b, q))).toBe(3);
});
