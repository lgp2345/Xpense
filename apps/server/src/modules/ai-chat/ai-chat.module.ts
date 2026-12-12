import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { IamModule } from "../iam/iam.module.js";
import { PersonalBookkeepingModule } from "../personal-bookkeeping/personal-bookkeeping.module.js";
import { RentalModule } from "../rental/rental.module.js";
import { AiChatController } from "./ai-chat.controller.js";
import { AiChatRepository } from "./ai-chat.repository.js";
import { ChatConfirmationService } from "./chat-confirmation.service.js";
import { ChatExecutionRepository } from "./chat-execution.repository.js";
import { ChatGenerationRepository } from "./chat-generation.repository.js";
import { ChatGenerationService } from "./chat-generation.service.js";
import { CHAT_MODEL, OpenAiChatModel } from "./chat-model.js";
import { ChatSnapshotRepository } from "./chat-snapshot.repository.js";
import { ChatStreamController } from "./chat-stream.controller.js";
import { ChatTaskController } from "./chat-task.controller.js";
import { ChatTaskRepository } from "./chat-task.repository.js";
import { ChatTaskService } from "./chat-task.service.js";
import { RentalChatToolsService } from "./rental-chat-tools.service.js";
@Module({
  imports: [PersonalBookkeepingModule, AuthModule, IamModule, RentalModule],
  controllers: [ChatTaskController, AiChatController, ChatStreamController],
  providers: [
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
