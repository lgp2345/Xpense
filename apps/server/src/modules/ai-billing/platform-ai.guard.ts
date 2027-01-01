import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { apiErrorCodes } from "../../common/errors/api-error.js";

/** 只信任 SessionAuthGuard 解析的身份，组织角色不授予平台管理权。 */
@Injectable()
export class PlatformAiGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { sessionContext } = context
      .switchToHttp()
      .getRequest<{ sessionContext?: SessionAuthContext }>();
    if (!sessionContext) {
      throw new UnauthorizedException({
        code: apiErrorCodes.unauthenticated,
        message: "缺少认证上下文",
      });
    }
    if (!sessionContext.isSuperAdmin) {
      throw new ForbiddenException({
        code: apiErrorCodes.forbidden,
        message: "仅超级管理员可管理平台 AI 服务",
      });
    }
    return true;
  }
}
