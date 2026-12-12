import type { RentalTenantSummary } from "@xpense/shared";
import { z } from "zod";
import { tenantDetailSchema } from "../rental/dto/tenant-detail.dto.js";
import type { TenantsService } from "../rental/tenants.service.js";
import { defineRentalTool, requireOrganizationAuthContext } from "./rental-tool-access.js";
import { rentalListKeyword } from "./rental-tool-input.js";

function summary({ id, name, type, isActive, contractCount }: RentalTenantSummary) {
  return { id, name, type, isActive, contractCount };
}
export function tenantChatTools(service: TenantsService) {
  return [
    defineRentalTool({
      name: "list_tenants",
      description: "按姓名查询租客。同名先让用户选择，不提供证件及联系方式。",
      requiredPermissions: ["rental_tenants:read"],
      inputSchema: z.strictObject({
        keyword: rentalListKeyword,
        isActive: z.boolean().optional(),
        page: z.int().positive().default(1),
        pageSize: z.int().min(1).max(20).default(20),
      }),
      execute: async (ctx, input) => {
        const { items, total, page, pageSize } = await service.list(
          requireOrganizationAuthContext(ctx),
          input,
        );
        return { items: items.map(summary), total, page, pageSize };
      },
    }),
    defineRentalTool({
      name: "get_tenant",
      description: "按已确认的租客标识查状态及合同数。",
      requiredPermissions: ["rental_tenants:read"],
      inputSchema: tenantDetailSchema,
      execute: async (ctx, input) =>
        summary(await service.detail(requireOrganizationAuthContext(ctx), input)),
    }),
  ];
}
