import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import type { AuthContext } from "../../common/auth/auth-context.js";
import { CurrentAuthContext } from "../../common/auth/current-auth-context.decorator.js";
import { RequirePermission } from "../iam/decorators/require-permission.decorator.js";
import { AuthGuard } from "../iam/guards/auth.guard.js";
import { RbacGuard } from "../iam/guards/rbac.guard.js";
import { type OrgUsageQuery, orgUsageSchema } from "./dto/usage-query.dto.js";
import { UsageQueryService } from "./usage-query.service.js";

@Controller("ai-usage")
@UseGuards(AuthGuard, RbacGuard)
export class UsageController {
  constructor(private readonly usage: UsageQueryService) {}
  @Get("list")
  @RequirePermission("ai_usage:read")
  list(
    @CurrentAuthContext() auth: AuthContext,
    @Query({ schema: orgUsageSchema }) q: OrgUsageQuery,
  ) {
    return this.usage.org(auth, q);
  }
  @Get("details/list")
  @RequirePermission("ai_usage:details")
  details(
    @CurrentAuthContext() auth: AuthContext,
    @Query({ schema: orgUsageSchema }) q: OrgUsageQuery,
  ) {
    return this.usage.details(auth, q);
  }
}
