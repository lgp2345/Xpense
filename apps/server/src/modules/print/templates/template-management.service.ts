import { ForbiddenException, Injectable } from "@nestjs/common";
import {
  type DetailQuery,
  type FieldsQuery,
  fieldsFor,
  type ListQuery,
  printScenes,
} from "@xpense/shared";
import { TemplateRepository } from "./template.repository.js";
import { permits, type Scope } from "./template-scope.js";
import { TemplateWriteService, type WriteCommand } from "./template-write.service.js";

function assertAccess(scope: Scope, catalog = false) {
  if (
    !permits(scope, "print_templates:read") &&
    !(catalog && permits(scope, "print_templates:create"))
  )
    throw new ForbiddenException();
}
@Injectable()
export class TemplateManagementService {
  constructor(
    private readonly templates: TemplateRepository,
    private readonly writer: TemplateWriteService,
  ) {}
  scenes(scope: Scope) {
    assertAccess(scope, true);
    return printScenes();
  }
  fields(scope: Scope, q: FieldsQuery) {
    assertAccess(scope, true);
    return fieldsFor(q.sceneCode);
  }
  list(scope: Scope, q: ListQuery) {
    assertAccess(scope);
    return this.templates.list(scope, q);
  }
  detail(scope: Scope, q: DetailQuery) {
    assertAccess(scope);
    return this.templates.detail(scope, q.id);
  }
  write(scope: Scope, cmd: WriteCommand) {
    return this.writer.write(scope, cmd);
  }
}
