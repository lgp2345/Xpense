import type { ServerResponse } from "node:http";
import { Body, Controller, HttpCode, Post, Res, UseGuards, UseInterceptors } from "@nestjs/common";
import type { ChatEvent } from "@xpense/shared";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { recordStreamOutcome } from "../../common/logging/http-log.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import { ChatErrorInterceptor } from "./chat-error.interceptor.js";
import { ChatGenerationService } from "./chat-generation.service.js";
import { scopedOwner } from "./chat-tool-scope.js";
import { type SendDto, type StopDto, sendSchema, stopSchema } from "./dto/ai-chat.dto.js";
@Controller("ai-chat/messages")
@UseGuards(SessionAuthGuard)
@UseInterceptors(ChatErrorInterceptor)
export class ChatStreamController {
  constructor(private readonly generation: ChatGenerationService) {}
  @Post("stop") @HttpCode(200) async stop(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Body({ schema: stopSchema }) input: StopDto,
  ) {
    await this.generation.stopGeneration(
      scopedOwner(ctx, input.space),
      input.conversationId,
      input.clientRequestId,
    );
    return { stopped: true };
  }
  @Post("send") async send(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Body({ schema: sendSchema }) input: SendDto,
    @Res() response: ServerResponse,
  ) {
    const controller = new AbortController();
    const close = () => controller.abort();
    response.once("close", close);
    if (response.destroyed) close();
    const emit = (event: ChatEvent) => {
      if (controller.signal.aborted || response.destroyed) return;
      if (event.type === "end") recordStreamOutcome(response, event.status);
      if (!response.headersSent)
        response.writeHead(200, {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-store, no-transform",
          "X-Accel-Buffering": "no",
        });
      response.write(`${JSON.stringify(event)}\n`);
    };
    try {
      await this.generation.run(ctx, input, controller.signal, emit);
      if (!response.destroyed) response.end();
    } catch (error) {
      if (!response.headersSent) throw error;
      recordStreamOutcome(response, "failed");
      response.destroy();
    } finally {
      response.off("close", close);
    }
  }
}
