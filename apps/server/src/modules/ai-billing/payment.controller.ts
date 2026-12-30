import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import {
  type PaymentChangeDto,
  type PaymentQuery,
  paymentChange,
  paymentQuery,
} from "./dto/payment.dto.js";
import { PaymentService } from "./payment.service.js";
import { PlatformAiGuard } from "./platform-ai.guard.js";
@Controller("platform/ai-payments")
@UseGuards(SessionAuthGuard, PlatformAiGuard)
export class PaymentController {
  constructor(private readonly service: PaymentService) {}
  @Get("list")
  list(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: paymentQuery }) dto: PaymentQuery,
  ) {
    return this.service.list(auth, dto);
  }
  @Post("record")
  @HttpCode(200)
  record(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Body({ schema: paymentChange }) dto: PaymentChangeDto,
  ) {
    return this.service.record(auth, dto);
  }
}
