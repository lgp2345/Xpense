import type { RentalCashTarget } from "@xpense/shared";
import { z } from "zod";
import type { RentalCashService } from "../rental/rental-cash.service.js";
import {
  defineRentalTool,
  type RentalToolContext,
  requireOrganizationAuthContext,
} from "./rental-tool-access.js";

const pagination = {
  page: z.int().positive().default(1),
  pageSize: z.int().min(1).max(20).default(20),
};
export function cashChatTools(service: RentalCashService) {
  async function list(
    ctx: RentalToolContext,
    target: RentalCashTarget,
    { page, pageSize }: { page: number; pageSize: number },
  ) {
    const result = await service.list(requireOrganizationAuthContext(ctx), {
      target,
      page,
      pageSize,
    });
    return {
      source: "rental",
      target,
      page,
      pageSize,
      total: result.total,
      items: result.items.map(({ id, kind, purpose, amountMinor, occurredOn, revokedAt }) => ({
        id,
        kind,
        purpose,
        amountMinor,
        occurredOn,
        revoked: revokedAt !== null,
      })),
    };
  }
  return [
    defineRentalTool({
      name: "list_bill_cash",
      description: "查指定账单收退款流水，含撤销状态。金额为账单币种最小单位，不从分页推算总额。",
      requiredPermissions: ["rental_bills:read"],
      inputSchema: z.strictObject({ billId: z.uuid(), ...pagination }),
      execute: (ctx, input) => list(ctx, { kind: "bill", billId: input.billId }, input),
    }),
    defineRentalTool({
      name: "list_settlement_cash",
      description: "查指定结算收退款流水，含撤销状态。金额为结算币种最小单位，不从分页推算总额。",
      requiredPermissions: ["rental_settlements:read"],
      inputSchema: z.strictObject({ settlementId: z.uuid(), ...pagination }),
      execute: (ctx, input) =>
        list(ctx, { kind: "settlement", settlementId: input.settlementId }, input),
    }),
  ];
}
