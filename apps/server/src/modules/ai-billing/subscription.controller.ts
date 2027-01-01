import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import {
  type MemberCap,
  memberCapSchema,
  type OrganizationAdjustment,
  organizationAdjustmentSchema,
} from "./dto/quota.dto.js";
import {
  type PurchaseDto,
  pauseSchema,
  purchaseSchema,
  resumeSchema,
  type StatusDto,
  type SubscriptionDetail,
  type SubscriptionQuery,
  subscriptionDetailSchema,
  subscriptionQuerySchema,
} from "./dto/subscription.dto.js";
import { PlatformAiGuard } from "./platform-ai.guard.js";
import { QuotaService } from "./quota.service.js";
import { SubscriptionService } from "./subscription.service.js";

@Controller("platform/ai-subscriptions")
@UseGuards(SessionAuthGuard, PlatformAiGuard)
export class SubscriptionController {
  constructor(
    private readonly service: SubscriptionService,
    private readonly quotas: QuotaService,
  ) {}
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
  @Post("pause")
  @HttpCode(200)
  pause(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: pauseSchema }) dto: StatusDto,
  ) {
    return this.service.changeStatus(auth, dto, "pause");
  }
  @Post("resume")
  @HttpCode(200)
  resume(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: resumeSchema }) dto: StatusDto,
  ) {
    return this.service.changeStatus(auth, dto, "resume");
  }
  @Post("adjust-quota")
  @HttpCode(200)
  adjust(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: organizationAdjustmentSchema }) dto: OrganizationAdjustment,
  ) {
    return this.quotas.platformChange(auth, dto);
  }
  @Post("member-cap")
  @HttpCode(200)
  cap(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: memberCapSchema }) dto: MemberCap,
  ) {
    return this.quotas.platformChange(auth, dto);
  }
}
