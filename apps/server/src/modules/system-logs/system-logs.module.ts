import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { IamModule } from "../iam/iam.module.js";
import { LogDelivery } from "./log-delivery.js";
import { LogWriterRepository } from "./log-writer.repository.js";
import { LogsController } from "./logs.controller.js";
import { LogsRepository } from "./logs.repository.js";
import { LogsService } from "./logs.service.js";
@Module({
  imports: [AuthModule, IamModule],
  controllers: [LogsController],
  providers: [LogsRepository, LogsService, LogDelivery, LogWriterRepository],
  exports: [LogDelivery],
})
export class SystemLogsModule {}
