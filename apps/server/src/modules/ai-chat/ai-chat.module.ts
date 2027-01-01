import { Module } from "@nestjs/common";
import { AiBillingModule } from "../ai-billing/ai-billing.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { IamModule } from "../iam/iam.module.js";
import { PersonalBookkeepingModule } from "../personal-bookkeeping/personal-bookkeeping.module.js";
import { RentalModule } from "../rental/rental.module.js";
import { AiChatController } from "./ai-chat.controller.js";
import { AiChatRepository } from "./ai-chat.repository.js";
import { AssetExecutionService } from "./asset-execution.service.js";
import { BillActions } from "./bill-actions.js";
import { BusinessExecutor } from "./business-executor.js";
import { CashActions } from "./cash-actions.js";
import { ChatBatchService } from "./chat-batch.service.js";
import { ChatBatchWorker } from "./chat-batch-worker.service.js";
import { ChatConfirmationService } from "./chat-confirmation.service.js";
import { ChatExecutionRepository } from "./chat-execution.repository.js";
import { ChatGenerationRepository } from "./chat-generation.repository.js";
import { ChatGenerationService } from "./chat-generation.service.js";
import { CHAT_MODEL, OpenAiChatModel } from "./chat-model.js";
import { ChatRetentionService } from "./chat-retention.service.js";
import { ChatSnapshotRepository } from "./chat-snapshot.repository.js";
import { ChatStreamController } from "./chat-stream.controller.js";
import { ChatTaskController } from "./chat-task.controller.js";
import { ChatTaskRepository } from "./chat-task.repository.js";
import { ChatTaskService } from "./chat-task.service.js";
import { ChatTraceService } from "./chat-trace.service.js";
import { ContractActions } from "./contract-actions.js";
import { MyUsageController } from "./my-usage.controller.js";
import { RentalChatToolsService } from "./rental-chat-tools.service.js";
@Module({
  imports: [AiBillingModule, PersonalBookkeepingModule, AuthModule, IamModule, RentalModule],
  controllers: [MyUsageController, ChatTaskController, AiChatController, ChatStreamController],
  providers: [
    ChatTraceService,
    ChatRetentionService,
    ChatBatchService,
    ChatBatchWorker,
    CashActions,
    BusinessExecutor,
    BillActions,
    ContractActions,
    AssetExecutionService,
    ChatExecutionRepository,
    ChatConfirmationService,
    ChatTaskRepository,
    ChatTaskService,
    ChatSnapshotRepository,
    RentalChatToolsService,
    AiChatRepository,
    ChatGenerationRepository,
    ChatGenerationService,
    { provide: CHAT_MODEL, useClass: OpenAiChatModel },
  ],
})
export class AiChatModule {}
