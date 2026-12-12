import { Module } from "@nestjs/common";
import { DbModule } from "../../db/db.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { IamModule } from "../iam/iam.module.js";
import { PersonalEntriesController } from "./personal-entries.controller.js";
import { PersonalEntriesRepository } from "./personal-entries.repository.js";
import { PersonalEntriesService } from "./personal-entries.service.js";
import { PersonalStatisticsController } from "./personal-statistics.controller.js";
import { PersonalStatisticsRepository } from "./personal-statistics.repository.js";
import { PersonalStatisticsService } from "./personal-statistics.service.js";
@Module({
  imports: [DbModule, AuthModule, IamModule],
  controllers: [PersonalEntriesController, PersonalStatisticsController],
  exports: [PersonalEntriesService, PersonalStatisticsService],
  providers: [
    PersonalEntriesRepository,
    PersonalEntriesService,
    PersonalStatisticsRepository,
    PersonalStatisticsService,
  ],
})
export class PersonalBookkeepingModule {}
