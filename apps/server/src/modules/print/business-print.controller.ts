import type { ServerResponse } from "node:http";
import { Body, Controller, Get, Post, Query, Res, UseGuards } from "@nestjs/common";
import {
  type AvailableQuery,
  availableSchema,
  type PreviewRequest,
  previewSchema,
} from "@xpense/shared";
import type { AuthContext } from "../../common/auth/auth-context.js";
import { CurrentAuthContext } from "../../common/auth/current-auth-context.decorator.js";
import { RequirePermission } from "../iam/decorators/require-permission.decorator.js";
import { AuthGuard } from "../iam/guards/auth.guard.js";
import { RbacGuard } from "../iam/guards/rbac.guard.js";
import { BusinessPrintService } from "./business-print.service.js";
@Controller("print")
@UseGuards(AuthGuard, RbacGuard)
@RequirePermission(["rental_bills:read", "rental_bills:print"])
export class BusinessPrintController {
  constructor(private readonly service: BusinessPrintService) {}
  @Get("templates/available")
  available(
    @CurrentAuthContext() auth: AuthContext,
    @Query({ schema: availableSchema }) q: AvailableQuery,
  ) {
    return this.service.available(auth, q);
  }
  @Post("preview")
  async preview(
    @CurrentAuthContext() auth: AuthContext,
    @Body({ schema: previewSchema }) q: PreviewRequest,
    @Res() response: ServerResponse,
  ) {
    const controller = new AbortController();
    const close = () => controller.abort();
    if (response.destroyed) return;
    response.once("close", close);
    try {
      const bytes = await this.service.preview(auth, q, controller.signal);
      if (response.destroyed || controller.signal.aborted) return;
      response.writeHead(200, {
        "Content-Type": "application/pdf",
        "Cache-Control": "private, no-store",
        "Content-Length": bytes.byteLength,
      });
      response.end(bytes);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      response.off("close", close);
    }
  }
}
