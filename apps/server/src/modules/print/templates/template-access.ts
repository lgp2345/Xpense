import { ForbiddenException } from "@nestjs/common";
import type { AuthContext } from "../../../common/auth/auth-context.js";
import type { SessionAuthContext } from "../../../common/auth/session-auth-context.js";
import type { Scope } from "./template-scope.js";
export function organizationScope(ctx: AuthContext): Scope {
  return {
    space: "organization",
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    permissions: ctx.permissions,
  };
}
export function platformScope(ctx: SessionAuthContext): Scope {
  if (ctx.accessScope !== "platform" || !ctx.isSuperAdmin) throw new ForbiddenException();
  return {
    space: "platform",
    organizationId: null,
    actorUserId: ctx.userId,
    permissions: ctx.permissions,
  };
}
