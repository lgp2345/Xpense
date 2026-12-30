import { Module } from "@nestjs/common";
import { ConversationUsageRepository } from "./conversation-usage.repository.js";
import { ConversationUsageService } from "./conversation-usage.service.js";
import { AiSubscriptionModule } from "./subscription.module.js";

@Module({
  imports: [AiSubscriptionModule],
  providers: [ConversationUsageService, ConversationUsageRepository],
  exports: [ConversationUsageService],
})
export class UsageQueryModule {}
