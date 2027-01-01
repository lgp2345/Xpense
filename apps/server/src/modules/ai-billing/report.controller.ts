import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import {
  type CallQuery,
  callQuery,
  overviewQuery,
  type ReportFilters,
  type ReportQuery,
  usageQuery,
} from "./dto/report.dto.js";
import { PlatformAiGuard } from "./platform-ai.guard.js";
import { ReportService } from "./report.service.js";
@Controller("platform")
@UseGuards(SessionAuthGuard, PlatformAiGuard)
export class ReportController {
  constructor(private readonly service: ReportService) {}
  @Get("ai-reports/overview") overview(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: overviewQuery }) q: ReportFilters,
  ) {
    return this.service.overview(auth, q);
  }
  @Get("ai-reports/usage/list") usage(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: usageQuery }) q: ReportQuery,
  ) {
    return this.service.usage(auth, q);
  }
  @Get("ai-calls/list") calls(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: callQuery }) q: CallQuery,
  ) {
    return this.service.calls(auth, q);
  }
}
