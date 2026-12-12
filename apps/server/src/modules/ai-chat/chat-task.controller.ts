import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import { ChatErrorInterceptor } from "./chat-error.interceptor.js";
import { ChatTaskService } from "./chat-task.service.js";
import {
  type PrepareInput,
  patchSchema,
  prepareSchema,
  type TaskId,
  type TaskPatch,
  taskIdSchema,
} from "./dto/chat-task.dto.js";
@Controller("ai-chat/tasks")
@UseGuards(SessionAuthGuard)
@UseInterceptors(ChatErrorInterceptor)
export class ChatTaskController {
  constructor(private readonly tasks: ChatTaskService) {}
  @Get("list") list(@CurrentSessionContext() auth: SessionAuthContext) {
    return this.tasks.list(auth);
  }
  @Get("detail") detail(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: taskIdSchema }) input: TaskId,
  ) {
    return this.tasks.detail(auth, input.id);
  }
  @Post("prepare") @HttpCode(200) prepare(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: prepareSchema }) input: PrepareInput,
  ) {
    return this.tasks.prepare(input, auth);
  }
  @Post("update") @HttpCode(200) update(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: patchSchema }) input: TaskPatch,
  ) {
    return this.tasks.updateDraft(auth, input);
  }
}
