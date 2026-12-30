import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { IamModule } from "../iam/iam.module.js";
import { ConversationUsageRepository } from "./conversation-usage.repository.js";
import { ConversationUsageService } from "./conversation-usage.service.js";
import { AiSubscriptionModule } from "./subscription.module.js";
import { UsageController } from "./usage.controller.js";
import { UsageQueryRepository } from "./usage-query.repository.js";
import { UsageQueryService } from "./usage-query.service.js";
@Module({
  imports: [AuthModule, IamModule, AiSubscriptionModule],
  controllers: [UsageController],
  providers: [
    UsageQueryService,
    UsageQueryRepository,
    ConversationUsageService,
    ConversationUsageRepository,
  ],
  exports: [UsageQueryService, ConversationUsageService],
})
export class UsageQueryModule {}
