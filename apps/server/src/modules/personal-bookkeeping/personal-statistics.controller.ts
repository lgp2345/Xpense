import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import { type PersonalMonthDto, personalMonthSchema } from "./dto/personal-entry-query.dto.js";
import { PersonalStatisticsService } from "./personal-statistics.service.js";
@Controller("personal-statistics")
@UseGuards(SessionAuthGuard)
export class PersonalStatisticsController {
  constructor(private readonly service: PersonalStatisticsService) {}
  @Get("monthly")
  monthly(
    @CurrentSessionContext() context: SessionAuthContext,
    @Query({ schema: personalMonthSchema }) input: PersonalMonthDto,
  ) {
    return this.service.monthly(context, input);
  }
}
