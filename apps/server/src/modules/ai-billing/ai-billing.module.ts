import { Module } from "@nestjs/common";
import { DbModule } from "../../db/db.module.js";
import { AuditModule } from "../audit/audit.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { IamModule } from "../iam/iam.module.js";
@Module({ imports: [DbModule, AuthModule, IamModule, AuditModule] })
export class AiBillingModule {}
