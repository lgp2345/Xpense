import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { IamModule } from "../iam/iam.module.js";
import { CommandRepository } from "./command.repository.js";
import { PaymentRepository } from "./payment.repository.js";
import { SubscriptionController } from "./subscription.controller.js";
import { SubscriptionRepository } from "./subscription.repository.js";
import { SubscriptionService } from "./subscription.service.js";

@Module({
  imports: [IamModule, AuditModule, AuthModule],
  providers: [CommandRepository, PaymentRepository, SubscriptionRepository, SubscriptionService],
  controllers: [SubscriptionController],
  exports: [CommandRepository, PaymentRepository],
})
export class AiSubscriptionModule {}
