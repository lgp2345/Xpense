import type { PermissionKey } from "@xpense/shared";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";

export type ChatReplyAccess = {
  requiredPermissions: PermissionKey[];
  containsContact: boolean;
};

export type ChatReplyAuthContext = Pick<SessionAuthContext, "isSuperAdmin" | "permissions">;

export function mergeChatReplyAccess(...accesses: readonly ChatReplyAccess[]): ChatReplyAccess {
  return {
    requiredPermissions: [...new Set(accesses.flatMap((access) => access.requiredPermissions))],
    containsContact: accesses.some((access) => access.containsContact),
  };
}

export function canReadReply(
  context: ChatReplyAuthContext,
  requiredPermissions: readonly PermissionKey[],
): boolean {
  return (
    context.isSuperAdmin ||
    requiredPermissions.every((permission) => context.permissions.includes(permission))
  );
}

export function visibleReplyContent(
  context: ChatReplyAuthContext,
  requiredPermissions: readonly PermissionKey[],
  content: string,
): string {
  return canReadReply(context, requiredPermissions) ? content : "当前无权查看";
}
