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
import { AiChatRepository } from "./ai-chat.repository.js";
import { ChatErrorInterceptor } from "./chat-error.interceptor.js";
import { ChatSnapshotRepository } from "./chat-snapshot.repository.js";
import { scopedOwner } from "./chat-tool-scope.js";
import {
  type CreateDto,
  createSchema,
  type HistoryDto,
  historySchema,
  type ListDto,
  listSchema,
  type SnapshotPageDto,
  snapshotPageSchema,
} from "./dto/ai-chat.dto.js";
@Controller("ai-chat")
@UseGuards(SessionAuthGuard)
@UseInterceptors(ChatErrorInterceptor)
export class AiChatController {
  constructor(
    private readonly repository: AiChatRepository,
    private readonly snapshots: ChatSnapshotRepository,
  ) {}
  @Get("snapshots/list") snapshotPage(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Query({ schema: snapshotPageSchema }) input: SnapshotPageDto,
  ) {
    return this.snapshots.page(scopedOwner(ctx, input.space), input);
  }
  @Get("conversations/list") list(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Query({ schema: listSchema }) input: ListDto,
  ) {
    return this.repository.list(scopedOwner(ctx, input.space), input);
  }
  @Post("conversations/create") @HttpCode(200) create(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Body({ schema: createSchema }) input: CreateDto,
  ) {
    return this.repository.create(scopedOwner(ctx, input.space), input.clientConversationId);
  }
  @Get("messages/list") history(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Query({ schema: historySchema }) input: HistoryDto,
  ) {
    return this.repository.history(scopedOwner(ctx, input.space), input, ctx);
  }
}
