import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { IamModule } from "../iam/iam.module.js";
import { PrintController } from "./print.controller.js";
import { PrintRepository } from "./print.repository.js";
import { ReceiptsRepository } from "./receipts.repository.js";
import { ReceiptsService } from "./receipts.service.js";
import { TemplatesService } from "./templates.service.js";
@Module({
  imports: [IamModule, AuthModule],
  controllers: [PrintController],
  providers: [PrintRepository, TemplatesService, ReceiptsRepository, ReceiptsService],
})
export class PrintModule {}
