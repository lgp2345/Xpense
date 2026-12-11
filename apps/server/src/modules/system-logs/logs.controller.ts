import {
  type CanActivate,
  Controller,
  type ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Query,
  UseGuards,
} from "@nestjs/common";
import type { LogQuery, OperationQuery } from "@xpense/shared";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import { detailSchema, listSchema, operationSchema, traceSchema } from "./dto/list-logs.dto.js";
import { LogsService } from "./logs.service.js";

@Injectable()
export class PlatformLogsGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const { sessionContext: auth } = context
      .switchToHttp()
      .getRequest<{ sessionContext: SessionAuthContext }>();
    if (auth.accessScope !== "platform" || !auth.isSuperAdmin)
      throw new ForbiddenException("仅平台超级管理员可查看日志");
    return true;
  }
}
@Controller("platform/logs")
@UseGuards(SessionAuthGuard, PlatformLogsGuard)
export class LogsController {
  constructor(private readonly service: LogsService) {}
  @Get("list") list(@Query({ schema: listSchema }) input: LogQuery) {
    return this.service.list(input);
  }
  @Get("detail") detail(@Query({ schema: detailSchema }) input: { id: string }) {
    return this.service.detail(input.id);
  }
  @Get("trace") trace(@Query({ schema: traceSchema }) input: { traceId: string }) {
    return this.service.trace(input.traceId);
  }

  @Get("operations/list") operations(@Query({ schema: operationSchema }) input: OperationQuery) {
    return this.service.operations(input);
  }
  @Get("operations/detail") operation(@Query({ schema: detailSchema }) input: { id: string }) {
    return this.service.operation(input.id);
  }
}
