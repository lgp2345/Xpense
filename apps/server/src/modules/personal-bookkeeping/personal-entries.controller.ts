import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import {
  type CreatePersonalEntryDto,
  createPersonalEntrySchema,
  type DeletePersonalEntryDto,
  deletePersonalEntrySchema,
  type UpdatePersonalEntryDto,
  updatePersonalEntrySchema,
} from "./dto/personal-entry.dto.js";
import {
  type ListPersonalEntriesDto,
  listPersonalEntriesSchema,
} from "./dto/personal-entry-query.dto.js";
import { PersonalEntriesService } from "./personal-entries.service.js";
@Controller("personal-entries")
@UseGuards(SessionAuthGuard)
export class PersonalEntriesController {
  constructor(private readonly service: PersonalEntriesService) {}
  @Get("list")
  list(
    @CurrentSessionContext() context: SessionAuthContext,
    @Query({ schema: listPersonalEntriesSchema }) input: ListPersonalEntriesDto,
  ) {
    return this.service.list(context, input);
  }
  @Post("create")
  @HttpCode(200)
  create(
    @CurrentSessionContext() context: SessionAuthContext,
    @Body({ schema: createPersonalEntrySchema }) input: CreatePersonalEntryDto,
  ) {
    return this.service.create(context, input);
  }
  @Post("update")
  @HttpCode(200)
  update(
    @CurrentSessionContext() context: SessionAuthContext,
    @Body({ schema: updatePersonalEntrySchema }) input: UpdatePersonalEntryDto,
  ) {
    return this.service.update(context, input);
  }
  @Post("delete")
  @HttpCode(200)
  delete(
    @CurrentSessionContext() context: SessionAuthContext,
    @Body({ schema: deletePersonalEntrySchema }) input: DeletePersonalEntryDto,
  ) {
    return this.service.delete(context, input);
  }
}
