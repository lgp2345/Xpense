import { BadRequestException, Injectable } from "@nestjs/common";
import type { PermissionKey } from "@xpense/shared";
import type { AuthContext } from "../../common/auth/auth-context.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import {
  confirmRentalDepositReceiptSchema,
  confirmRentalRefundSchema,
  recordRentalReceiptSchema,
  revokeRentalCashSchema,
} from "../rental/dto/rental-cash.dto.js";
import { type CashPreviewRequest, RentalCashService } from "../rental/rental-cash.service.js";

const protectedFields = { expectedVersion: true, idempotencyKey: true } as const;
export const cashSchemas = {
  "cash.receipt": recordRentalReceiptSchema.omit(protectedFields),
  "cash.deposit": confirmRentalDepositReceiptSchema.omit(protectedFields),
  "cash.refund": confirmRentalRefundSchema.omit(protectedFields),
  "cash.revokeReceipt": revokeRentalCashSchema.omit(protectedFields),
  "cash.revokeRefund": revokeRentalCashSchema.omit(protectedFields),
};
type Action = keyof typeof cashSchemas;
export function isCash(action: string): action is Action {
  return Object.hasOwn(cashSchemas, action);
}
export const cashPermissions: Record<Action, PermissionKey[]> = {
  "cash.receipt": ["rental_receipts:create"],
  "cash.deposit": ["rental_receipts:create", "rental_bills:read"],
  "cash.refund": ["rental_refunds:create"],
  "cash.revokeReceipt": ["rental_receipts:revoke"],
  "cash.revokeRefund": ["rental_refunds:revoke"],
};
function parse(action: Action, values: Record<string, unknown>): CashPreviewRequest {
  switch (action) {
    case "cash.receipt":
      return { kind: "receipt", request: cashSchemas[action].parse(values) };
    case "cash.deposit":
      return { kind: "deposit", request: cashSchemas[action].parse(values) };
    case "cash.refund":
      return { kind: "refund", request: cashSchemas[action].parse(values) };
    case "cash.revokeReceipt":
      return { kind: "revokeReceipt", request: cashSchemas[action].parse(values) };
    case "cash.revokeRefund":
      return { kind: "revokeRefund", request: cashSchemas[action].parse(values) };
  }
}
@Injectable()
export class CashActions {
  constructor(private readonly cash: RentalCashService) {}
  async prepareCash(
    auth: AuthContext,
    action: Action,
    values: Record<string, unknown>,
    tx: AppDbTransaction,
  ) {
    if (!cashSchemas[action].safeParse(values).success)
      throw new BadRequestException("请核对单笔资金目标、金额和日期");
    const input = parse(action, values);
    const context = await this.cash.previewCash(auth, input, tx);
    return { values: input.request, context };
  }
  async execute(
    auth: AuthContext,
    action: Action,
    values: Record<string, unknown>,
    tx: AppDbTransaction,
    context: Record<string, unknown>,
    idempotencyKey: string,
  ) {
    const data = { ...values, expectedVersion: context.version, idempotencyKey };
    switch (action) {
      case "cash.receipt":
        return (await this.cash.recordReceipt(auth, recordRentalReceiptSchema.parse(data), tx)).id;
      case "cash.deposit":
        return (
          await this.cash.confirmDepositReceipt(
            auth,
            confirmRentalDepositReceiptSchema.parse(data),
            tx,
          )
        ).id;
      case "cash.refund":
        return (await this.cash.confirmRefund(auth, confirmRentalRefundSchema.parse(data), tx)).id;
      case "cash.revokeReceipt":
        return (await this.cash.revokeReceipt(auth, revokeRentalCashSchema.parse(data), tx)).id;
      case "cash.revokeRefund":
        return (await this.cash.revokeRefund(auth, revokeRentalCashSchema.parse(data), tx)).id;
    }
  }
}
