import { ForbiddenException } from "@nestjs/common";
import type { ChatSpace } from "@xpense/shared";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";

export type Payer =
  | { kind: "organization"; organizationId: string }
  | { kind: "platform"; organizationId: null };
export function resolvePayer(auth: SessionAuthContext, space: ChatSpace): Payer {
  if (space !== "platform" && auth.organizationId)
    return { kind: "organization", organizationId: auth.organizationId };
  if (space !== "organization" && auth.isSuperAdmin)
    return { kind: "platform", organizationId: null };
  throw new ForbiddenException("无权使用该 AI 空间");
}
