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
import { CurrentSessionContext } from "../../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../../iam/guards/session-auth.guard.js";
import { platformScope } from "./template-access.js";
import { TemplateManagementService } from "./template-management.service.js";
@Controller("platform/print")
@UseGuards(SessionAuthGuard)
export class PlatformTemplatesController {
  constructor(private readonly service: TemplateManagementService) {}
  @Get("scenes/list")
  scenes(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Query({ schema: scenesSchema }) _input: Record<string, never>,
  ) {
    return this.service.scenes(platformScope(ctx));
  }
  @Get("scenes/fields")
  fields(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Query({ schema: fieldsSchema }) input: FieldsQuery,
  ) {
    return this.service.fields(platformScope(ctx), input);
  }
  @Get("templates/list")
  list(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Query({ schema: listSchema }) input: ListQuery,
  ) {
    return this.service.list(platformScope(ctx), input);
  }
  @Get("templates/detail")
  detail(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Query({ schema: detailSchema }) input: DetailQuery,
  ) {
    return this.service.detail(platformScope(ctx), input);
  }
  @Post("templates/create")
  @HttpCode(200)
  create(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Body({ schema: createTemplateSchema }) input: CreateTemplate,
  ) {
    return this.service.write(platformScope(ctx), { action: "create", input });
  }
  @Post("templates/update")
  @HttpCode(200)
  update(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Body({ schema: updateTemplateSchema }) input: UpdateTemplate,
  ) {
    return this.service.write(platformScope(ctx), { action: "update", input });
  }
  @Post("templates/delete")
  @HttpCode(200)
  delete(
    @CurrentSessionContext() ctx: SessionAuthContext,
    @Body({ schema: deleteTemplateSchema }) input: DeleteTemplate,
  ) {
    return this.service.write(platformScope(ctx), { action: "delete", input });
  }
}
