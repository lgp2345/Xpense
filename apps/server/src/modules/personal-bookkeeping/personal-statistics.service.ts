import { Injectable } from "@nestjs/common";
import type { PersonalMonthQuery } from "@xpense/shared";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { withPersonalBookkeepingErrors } from "./personal-bookkeeping-error.js";
import { PersonalStatisticsRepository } from "./personal-statistics.repository.js";
@Injectable()
export class PersonalStatisticsService {
  constructor(private readonly statistics: PersonalStatisticsRepository) {}
  monthly(context: SessionAuthContext, input: PersonalMonthQuery) {
    return withPersonalBookkeepingErrors(() =>
      this.statistics.monthly(context.userId, input.month),
    );
  }
}
