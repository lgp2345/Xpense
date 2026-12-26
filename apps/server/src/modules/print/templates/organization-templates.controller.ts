import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from "@nestjs/common";
import {
  type CreateTemplate,
  createTemplateSchema,
  type DeleteTemplate,
  type DetailQuery,
  deleteTemplateSchema,
  detailSchema,
  type FieldsQuery,
  fieldsSchema,
  type ListQuery,
  listSchema,
  scenesSchema,
  type UpdateTemplate,
  updateTemplateSchema,
} from "@xpense/shared";
import type { AuthContext } from "../../../common/auth/auth-context.js";
import { CurrentAuthContext } from "../../../common/auth/current-auth-context.decorator.js";
import { RequirePermission } from "../../iam/decorators/require-permission.decorator.js";
import { AuthGuard } from "../../iam/guards/auth.guard.js";
import { RbacGuard } from "../../iam/guards/rbac.guard.js";
import { organizationScope } from "./template-access.js";
import { TemplateManagementService } from "./template-management.service.js";
@Controller("print")
@UseGuards(AuthGuard, RbacGuard)
export class OrganizationTemplatesController {
  constructor(private readonly service: TemplateManagementService) {}
  @Get("scenes/list")
  scenes(
    @CurrentAuthContext() ctx: AuthContext,
    @Query({ schema: scenesSchema }) _input: Record<string, never>,
  ) {
    return this.service.scenes(organizationScope(ctx));
  }
  @Get("scenes/fields")
  fields(
    @CurrentAuthContext() ctx: AuthContext,
    @Query({ schema: fieldsSchema }) input: FieldsQuery,
  ) {
    return this.service.fields(organizationScope(ctx), input);
  }
  @Get("templates/list")
  @RequirePermission("print_templates:read")
  list(@CurrentAuthContext() ctx: AuthContext, @Query({ schema: listSchema }) input: ListQuery) {
    return this.service.list(organizationScope(ctx), input);
  }
  @Get("templates/detail")
  @RequirePermission("print_templates:read")
  detail(
    @CurrentAuthContext() ctx: AuthContext,
    @Query({ schema: detailSchema }) input: DetailQuery,
  ) {
    return this.service.detail(organizationScope(ctx), input);
  }
  @Post("templates/create")
  @HttpCode(200)
  @RequirePermission("print_templates:create")
  create(
    @CurrentAuthContext() ctx: AuthContext,
    @Body({ schema: createTemplateSchema }) input: CreateTemplate,
  ) {
    return this.service.write(organizationScope(ctx), { action: "create", input });
  }
  @Post("templates/update")
  @HttpCode(200)
  @RequirePermission("print_templates:update")
  update(
    @CurrentAuthContext() ctx: AuthContext,
    @Body({ schema: updateTemplateSchema }) input: UpdateTemplate,
  ) {
    return this.service.write(organizationScope(ctx), { action: "update", input });
  }
  @Post("templates/delete")
  @HttpCode(200)
  @RequirePermission("print_templates:delete")
  delete(
    @CurrentAuthContext() ctx: AuthContext,
    @Body({ schema: deleteTemplateSchema }) input: DeleteTemplate,
  ) {
    return this.service.write(organizationScope(ctx), { action: "delete", input });
  }
}
