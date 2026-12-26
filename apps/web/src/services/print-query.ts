import type { QueryClient } from "@tanstack/react-query";
import type { ListQuery, SceneCode, Space } from "@xpense/shared";
export function printContextKey(sessionId: string, space: Space, organizationId: string | null) {
  return JSON.stringify([sessionId, space, organizationId]);
}
export const printKeys = {
  root: (context: string) => ["print", context] as const,
  list: (context: string, q: ListQuery) => [...printKeys.root(context), "list", q] as const,
  fields: (context: string, scene: SceneCode) =>
    [...printKeys.root(context), "fields", scene] as const,
  detail: (context: string, id: string) => [...printKeys.root(context), "detail", id] as const,
};
export function invalidatePrintQueries(client: QueryClient, context: string) {
  return client.invalidateQueries({ queryKey: printKeys.root(context) });
}
export function clearPrintQueries(client: QueryClient, context: string) {
  client.removeQueries({ queryKey: printKeys.root(context) });
}
