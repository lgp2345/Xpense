import { ForbiddenException } from "@nestjs/common";
import type { ChatSpace } from "@xpense/shared";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
export type ChatOwner = {
  activeOrganizationId?: string | null;
  viewer?: Pick<SessionAuthContext, "permissions" | "isSuperAdmin">;
  userId: string;
  space: ChatSpace;
  organizationId: string | null;
};
export function chatOwner(ctx: SessionAuthContext, space: ChatSpace): ChatOwner {
  if (space === "platform" && !ctx.isSuperAdmin) throw new ForbiddenException("没有平台访问权限");
  if (space === "organization" && !ctx.organizationId) throw new ForbiddenException("请先选择组织");
  return {
    userId: ctx.userId,
    space,
    organizationId: space === "organization" ? ctx.organizationId : null,
  };
}
