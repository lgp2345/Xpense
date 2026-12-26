import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  type AvailableQuery,
  inspectDraft,
  type PreviewRequest,
  printDraftSchema,
} from "@xpense/shared";
import { eq } from "drizzle-orm";
import type { AuthContext } from "../../common/auth/auth-context.js";
import type { AppDb } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";
import { organizations, users } from "../../db/schema.js";
import { RenderService } from "./render/render.service.js";
import { buildBillData } from "./scenes/bill-data.js";
import { BillSourceService } from "./scenes/bill-source.service.js";
import { TemplateRepository } from "./templates/template.repository.js";
import { organizationScope } from "./templates/template-access.js";
@Injectable()
export class BusinessPrintService {
  constructor(
    @Inject(DB) private readonly db: AppDb,
    private readonly bills: BillSourceService,
    private readonly templates: TemplateRepository,
    private readonly renderer: RenderService,
  ) {}
  async available(auth: AuthContext, q: AvailableQuery) {
    await this.bills.read(auth, q);
    return this.templates.available(auth.organizationId, q);
  }
  async preview(auth: AuthContext, q: PreviewRequest, signal: AbortSignal) {
    const bill = await this.bills.read(auth, q);
    const stale = () => new ConflictException("模板已变化，请刷新后重新选择");
    const template = await this.templates
      .detail(organizationScope(auth), q.templateId)
      .catch((error) => {
        if (error instanceof NotFoundException) throw stale();
        throw error;
      });
    if (
      template.version !== q.expectedVersion ||
      template.sceneCode !== q.sceneCode ||
      !template.enabled ||
      inspectDraft(template).length
    )
      throw stale();
    const draft = printDraftSchema.strip().parse(template);
    const [context] = await this.db
      .select({ printedBy: users.username, timeZone: organizations.timezone })
      .from(users)
      .innerJoin(organizations, eq(organizations.id, auth.organizationId))
      .where(eq(users.id, auth.userId));
    if (!context) throw new NotFoundException("打印信息不可用");
    const data = buildBillData(bill, { ...context, now: new Date() });
    try {
      return await this.renderer.render({ draft, data }, signal);
    } catch (error) {
      if (!(error instanceof Error && "code" in error)) throw error;
      const { code, message } = error;
      if (code === "PRINT_BUSY" || code === "PRINT_TIMEOUT")
        throw new HttpException({ code, message }, 429);
      if (code === "PRINT_LIMIT" || code === "PRINT_OVERFLOW" || code === "PRINT_FAILED")
        throw new BadRequestException({ code, message });
      throw error;
    }
  }
}
