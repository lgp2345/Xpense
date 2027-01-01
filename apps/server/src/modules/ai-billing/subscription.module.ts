import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { IamModule } from "../iam/iam.module.js";
import { CommandRepository } from "./command.repository.js";
import { EntitlementRepository } from "./entitlement.repository.js";
import { EntitlementService } from "./entitlement.service.js";
import { PaymentController } from "./payment.controller.js";
import { PaymentRepository } from "./payment.repository.js";
import { PaymentService } from "./payment.service.js";
import { QuotaController } from "./quota.controller.js";
import { QuotaRepository } from "./quota.repository.js";
import { QuotaService } from "./quota.service.js";
import { QuotaBatchService } from "./quota-batch.service.js";
import { SubscriptionController } from "./subscription.controller.js";
import { SubscriptionRepository } from "./subscription.repository.js";
import { SubscriptionService } from "./subscription.service.js";

@Module({
  imports: [IamModule, AuditModule, AuthModule],
  providers: [
    QuotaBatchService,
    QuotaService,
    QuotaRepository,
    EntitlementService,
    EntitlementRepository,
    CommandRepository,
    PaymentRepository,
    PaymentService,
    SubscriptionRepository,
    SubscriptionService,
  ],
  controllers: [PaymentController, QuotaController, SubscriptionController],
  exports: [QuotaService, EntitlementService, CommandRepository, PaymentRepository],
})
export class AiSubscriptionModule {}
