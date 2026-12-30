import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from "@nestjs/common";
import type { AuthContext } from "../../common/auth/auth-context.js";
import { CurrentAuthContext } from "../../common/auth/current-auth-context.decorator.js";
import { RequirePermission } from "../iam/decorators/require-permission.decorator.js";
import { AuthGuard } from "../iam/guards/auth.guard.js";
import { RbacGuard } from "../iam/guards/rbac.guard.js";
import {
  type QuotaQuery,
  type QuotaUpdateDto,
  quotaQuerySchema,
  quotaUpdateSchema,
  type TargetQuery,
  targetQuerySchema,
} from "./dto/quota.dto.js";
import { QuotaService } from "./quota.service.js";

@Controller("ai-quotas")
@UseGuards(AuthGuard, RbacGuard)
export class QuotaController {
  constructor(private readonly service: QuotaService) {}
  @Get("list")
  @RequirePermission("ai_quotas:read")
  list(
    @CurrentAuthContext() auth: AuthContext,
    @Query({ schema: quotaQuerySchema }) dto: QuotaQuery,
  ) {
    return this.service.list(auth, dto);
  }
  // 目标列表依据已校验的操作类型在服务中逐项验权。
  @Get("targets/list")
  targets(
    @CurrentAuthContext() auth: AuthContext,
    @Query({ schema: targetQuerySchema }) dto: TargetQuery,
  ) {
    return this.service.targets(auth, dto);
  }
  @Post("update")
  @HttpCode(200)
  @RequirePermission("ai_quotas:update")
  update(
    @CurrentAuthContext() auth: AuthContext,
    @Body({ schema: quotaUpdateSchema }) dto: QuotaUpdateDto,
  ) {
    return this.service.update(auth, dto);
  }
}
