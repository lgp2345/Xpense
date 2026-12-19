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
import type { z } from "zod";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import { batchSchema, ChatBatchService, controlSchema } from "./chat-batch.service.js";
import { ChatConfirmationService } from "./chat-confirmation.service.js";
import { ChatErrorInterceptor } from "./chat-error.interceptor.js";
import { ChatRetentionService, deleteConversationSchema } from "./chat-retention.service.js";
import { ChatTaskService } from "./chat-task.service.js";
import { ChatTraceService, traceSchema } from "./chat-trace.service.js";
import {
  type ConfirmTaskDto,
  confirmTaskSchema,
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
  constructor(
    private readonly trace: ChatTraceService,
    private readonly retention: ChatRetentionService,
    private readonly batches: ChatBatchService,
    private readonly tasks: ChatTaskService,
    private readonly confirmations: ChatConfirmationService,
  ) {}
  @Get("trace") getTrace(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: traceSchema }) input: z.output<typeof traceSchema>,
  ) {
    return this.trace.getTraceSummary(auth, input);
  }
  @Post("delete-conversation") @HttpCode(200) deleteConversation(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: deleteConversationSchema }) input: z.output<typeof deleteConversationSchema>,
  ) {
    return this.retention.deleteConversation(auth, input);
  }
  @Post("batch") @HttpCode(200) batch(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: batchSchema }) input: z.output<typeof batchSchema>,
  ) {
    return this.batches.enqueue(auth, input);
  }
  @Get("batches") batchesList(@CurrentSessionContext() auth: SessionAuthContext) {
    return this.batches.list(auth);
  }
  @Post("batch-control") @HttpCode(200) control(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: controlSchema }) input: z.output<typeof controlSchema>,
  ) {
    return this.batches.control(auth, input);
  }
  @Post("confirm") @HttpCode(200) confirm(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: confirmTaskSchema }) input: ConfirmTaskDto,
  ) {
    return this.confirmations.confirm(auth, input);
  }
  @Post("restore") @HttpCode(200) restore(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: taskIdSchema }) input: TaskId,
  ) {
    return this.tasks.restore(auth, input.id);
  }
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
