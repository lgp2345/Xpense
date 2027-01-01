import { Module } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { TransformInterceptor } from "./common/interceptors/transform.interceptor.js";
import { createValidationPipe } from "./common/validation/create-validation-pipe.js";
import { ServerConfigModule } from "./config/config.module.js";
import { DbModule } from "./db/db.module.js";
import { FoundationModule } from "./foundation/foundation.module.js";
import { AiBillingModule } from "./modules/ai-billing/ai-billing.module.js";
import { AiChatModule } from "./modules/ai-chat/ai-chat.module.js";
import { AuditModule } from "./modules/audit/audit.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { IamModule } from "./modules/iam/iam.module.js";
import { OrganizationsModule } from "./modules/organizations/organizations.module.js";
import { PersonalBookkeepingModule } from "./modules/personal-bookkeeping/personal-bookkeeping.module.js";
import { PrintModule } from "./modules/print/print.module.js";
import { RentalModule } from "./modules/rental/rental.module.js";
import { OperationExceptionFilter } from "./modules/system-logs/operation-exception.filter.js";
import { SystemLogsModule } from "./modules/system-logs/system-logs.module.js";
import { UserModule } from "./modules/user/user.module.js";

@Module({
  imports: [
    ServerConfigModule,
    DbModule,
    SystemLogsModule,
    FoundationModule,
    AiBillingModule,
    AiChatModule,
    AuthModule,
    OrganizationsModule,
    IamModule,
    UserModule,
    AuditModule,
    RentalModule,
    PrintModule,
    PersonalBookkeepingModule,
  ],
  providers: [
    {
      provide: APP_PIPE,
      useFactory: createValidationPipe,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TransformInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: OperationExceptionFilter,
    },
  ],
})
export class AppModule {}
