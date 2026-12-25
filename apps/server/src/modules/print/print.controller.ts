import { Body, Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import {
  type ReceiptRequest,
  type ReceiptResult,
  receiptRequest,
  type TemplateRequest,
  type TemplateResult,
  templateRequest,
} from "@xpense/shared";
import type { AuthContext } from "../../common/auth/auth-context.js";
import { CurrentAuthContext } from "../../common/auth/current-auth-context.decorator.js";
import { RequirePermission } from "../iam/decorators/require-permission.decorator.js";
import { AuthGuard } from "../iam/guards/auth.guard.js";
import { RbacGuard } from "../iam/guards/rbac.guard.js";
import { ReceiptsService } from "./receipts.service.js";
import { TemplatesService } from "./templates.service.js";

@Controller("print")
@UseGuards(AuthGuard, RbacGuard)
export class PrintController {
  constructor(
    private readonly templates: TemplatesService,
    private readonly receipts: ReceiptsService,
  ) {}
  @Post("templates")
  @HttpCode(200)
  @RequirePermission("print_templates:read")
  manage(
    @CurrentAuthContext() auth: AuthContext,
    @Body({ schema: templateRequest }) input: TemplateRequest,
  ): Promise<TemplateResult> {
    return this.templates.run(auth, input);
  }
  @Post("receipts")
  @HttpCode(200)
  @RequirePermission("rental_bills:read")
  receipt(
    @CurrentAuthContext() auth: AuthContext,
    @Body({ schema: receiptRequest }) input: ReceiptRequest,
  ): Promise<ReceiptResult> {
    return this.receipts.run(auth, input);
  }
}
