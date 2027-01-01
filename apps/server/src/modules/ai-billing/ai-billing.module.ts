import { Module } from "@nestjs/common";
import { DbModule } from "../../db/db.module.js";
import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { IamModule } from "../iam/iam.module.js";
import { CostActionController } from "./cost-action.controller.js";
import { CostActionService } from "./cost-action.service.js";
import { MaintenanceService } from "./maintenance.service.js";
import { MeteringService } from "./metering.service.js";
import { PriceController } from "./price.controller.js";
import { PriceService } from "./price.service.js";
import { ReportController } from "./report.controller.js";
import { ReportRepository } from "./report.repository.js";
import { ReportService } from "./report.service.js";
import { RetentionController } from "./retention.controller.js";
import { RetentionService } from "./retention.service.js";
import { AiSubscriptionModule } from "./subscription.module.js";
import { UsageQueryModule } from "./usage-query.module.js";
@Module({
  imports: [DbModule, AuthModule, IamModule, AuditModule, UsageQueryModule, AiSubscriptionModule],
  providers: [
    ReportRepository,
    ReportService,
    MaintenanceService,
    RetentionService,
    CostActionService,
    MeteringService,
    PriceService,
  ],
  controllers: [ReportController, RetentionController, CostActionController, PriceController],
  exports: [MeteringService, UsageQueryModule, AiSubscriptionModule],
})
export class AiBillingModule {}
