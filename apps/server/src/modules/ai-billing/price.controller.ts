import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import { aiCommandSchema } from "./dto/ai-command.dto.js";
import { PlatformAiGuard } from "./platform-ai.guard.js";
import { priceSchema } from "./price.rules.js";
import { PriceService } from "./price.service.js";

/** 平台按厂商与模型查看价格历史。 */
const query = z.strictObject({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  provider: z.string().optional(),
  model: z.string().optional(),
});
const create = priceSchema.safeExtend(aiCommandSchema.shape);
@Controller("platform/ai-prices")
@UseGuards(SessionAuthGuard, PlatformAiGuard)
export class PriceController {
  constructor(private readonly prices: PriceService) {}
  @Get("list") list(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: query }) q: z.output<typeof query>,
  ) {
    return this.prices.list(auth, q);
  }
  @Post("create") @HttpCode(200) create(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: create }) dto: z.output<typeof create>,
  ) {
    return this.prices.create(auth, dto);
  }
}
