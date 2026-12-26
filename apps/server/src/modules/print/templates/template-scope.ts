import type { PermissionKey } from "@xpense/shared";
export type Scope = { actorUserId: string; permissions: readonly PermissionKey[] } & (
  | { space: "platform"; organizationId: null }
  | { space: "organization"; organizationId: string }
);
export function permits(scope: Scope, key: PermissionKey) {
  return scope.space === "platform" || scope.permissions.includes(key);
}
