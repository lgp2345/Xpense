import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { IamModule } from "../iam/iam.module.js";
import { RentalModule } from "../rental/rental.module.js";
import { BusinessPrintController } from "./business-print.controller.js";
import { BusinessPrintService } from "./business-print.service.js";
import { RenderService } from "./render/render.service.js";
import { BillSourceService } from "./scenes/bill-source.service.js";
import { OrganizationTemplatesController } from "./templates/organization-templates.controller.js";
import { PlatformTemplatesController } from "./templates/platform-templates.controller.js";
import { TemplateRepository } from "./templates/template.repository.js";
import { TemplateManagementService } from "./templates/template-management.service.js";
import { TemplateWriteService } from "./templates/template-write.service.js";
@Module({
  imports: [RentalModule, AuthModule, IamModule],
  controllers: [
    BusinessPrintController,
    OrganizationTemplatesController,
    PlatformTemplatesController,
  ],
  providers: [
    BusinessPrintService,
    BillSourceService,
    RenderService,
    TemplateRepository,
    TemplateWriteService,
    TemplateManagementService,
  ],
})
export class PrintModule {}
