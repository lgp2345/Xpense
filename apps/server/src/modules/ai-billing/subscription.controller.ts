import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import {
  type PurchaseDto,
  purchaseSchema,
  type SubscriptionDetail,
  type SubscriptionQuery,
  subscriptionDetailSchema,
  subscriptionQuerySchema,
} from "./dto/subscription.dto.js";
import { PlatformAiGuard } from "./platform-ai.guard.js";
import { SubscriptionService } from "./subscription.service.js";

@Controller("platform/ai-subscriptions")
@UseGuards(SessionAuthGuard, PlatformAiGuard)
export class SubscriptionController {
  constructor(private readonly service: SubscriptionService) {}
  @Get("list")
  list(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: subscriptionQuerySchema }) dto: SubscriptionQuery,
  ) {
    return this.service.list(auth, dto);
  }
  @Get("detail")
  detail(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: subscriptionDetailSchema }) dto: SubscriptionDetail,
  ) {
    return this.service.detail(auth, dto);
  }
  @Post("create")
  @HttpCode(200)
  create(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: purchaseSchema.extend({ mode: z.literal("open") }) }) dto: PurchaseDto,
  ) {
    return this.service.purchase(auth, dto);
  }
  @Post("renew")
  @HttpCode(200)
  renew(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: purchaseSchema.extend({ mode: z.literal("renew") }) }) dto: PurchaseDto,
  ) {
    return this.service.purchase(auth, dto);
  }
}
