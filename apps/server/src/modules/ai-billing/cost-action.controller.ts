import { Body, Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import type { z } from "zod";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import { CostActionService, closeSchema, recalculateSchema } from "./cost-action.service.js";
import { PlatformAiGuard } from "./platform-ai.guard.js";
@Controller("platform/ai-calls")
@UseGuards(SessionAuthGuard, PlatformAiGuard)
export class CostActionController {
  constructor(private readonly actions: CostActionService) {}
  @Post("close") @HttpCode(200) close(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: closeSchema }) dto: z.output<typeof closeSchema>,
  ) {
    return this.actions.close(auth, dto);
  }
  @Post("recalculate") @HttpCode(200) recalculate(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: recalculateSchema }) dto: z.output<typeof recalculateSchema>,
  ) {
    return this.actions.recalculate(auth, dto);
  }
}
