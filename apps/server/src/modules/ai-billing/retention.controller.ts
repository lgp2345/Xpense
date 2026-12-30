import { Body, Controller, Get, HttpCode, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import { aiVersionedCommandSchema } from "./dto/ai-command.dto.js";
import { PlatformAiGuard } from "./platform-ai.guard.js";
import { RetentionService } from "./retention.service.js";

const update = aiVersionedCommandSchema.extend({ months: z.int().min(1).max(120) });
@Controller("platform/ai-retention")
@UseGuards(SessionAuthGuard, PlatformAiGuard)
export class RetentionController {
  constructor(private readonly service: RetentionService) {}
  @Get("detail") detail(@CurrentSessionContext() auth: SessionAuthContext) {
    return this.service.detail(auth);
  }
  @Post("update") @HttpCode(200) update(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: update }) dto: z.output<typeof update>,
  ) {
    return this.service.update(auth, dto);
  }
}
