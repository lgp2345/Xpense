import { BadRequestException, ConflictException, Injectable } from "@nestjs/common";
import type { PermissionKey } from "@xpense/shared";
import { z } from "zod";
import type { AuthContext } from "../../common/auth/auth-context.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import { BillsService } from "../rental/bills.service.js";
import { BillsReadService } from "../rental/bills-read.service.js";
import { generateBillsSchema } from "../rental/dto/generate-bills.dto.js";
import { billGenerationInputShape } from "../rental/dto/preview-bills.dto.js";
import {
  generateRentalPeriodBillSchema,
  previewRentalPeriodBillSchema,
  voidRentalPeriodBillSchema,
} from "../rental/dto/rental-period-bills.dto.js";
import { PeriodBillVoidService } from "../rental/period-bill-void.service.js";
import { PeriodBillsService } from "../rental/period-bills.service.js";

export const billSchemas = {
  "bill.deposit": z.strictObject(billGenerationInputShape),
  "bill.period": previewRentalPeriodBillSchema,
  "bill.void": voidRentalPeriodBillSchema.omit({ expectedVersion: true, idempotencyKey: true }),
};
type BillAction = keyof typeof billSchemas;
const read: PermissionKey[] = ["rental_contracts:read", "rental_bills:read"];
export const billPermissions: Record<BillAction, PermissionKey[]> = {
  "bill.deposit": [...read, "rental_bills:generate"],
  "bill.period": [...read, "rental_period_bills:generate"],
  "bill.void": [...read, "rental_period_bills:void"],
};
export function isBill(action: string): action is BillAction {
  return Object.hasOwn(billSchemas, action);
}
@Injectable()
export class BillActions {
  constructor(
    private readonly deposits: BillsService,
    private readonly periods: PeriodBillsService,
    private readonly reads: BillsReadService,
    private readonly voids: PeriodBillVoidService,
  ) {}
  async prepareBill(
    auth: AuthContext,
    action: BillAction,
    input: Record<string, unknown>,
    tx: AppDbTransaction,
  ) {
    const parsed = billSchemas[action].safeParse(input);
    if (!parsed.success) throw new BadRequestException("请核对合同、账期和读数");
    const values = parsed.data;
    if ("billId" in values) {
      const {
        canVoid,
        version,
        billNumber,
        amountMinor,
        currencyCode,
        periodStart,
        periodEnd,
        contractId,
      } = await this.reads.detail(auth, { id: values.billId }, tx);
      if (!canVoid) throw new ConflictException("当前账单不可作废");
      return {
        values,
        context: {
          version,
          billNumber,
          amountMinor,
          currencyCode,
          periodStart,
          periodEnd,
          contractId,
        },
      };
    }
    if ("scope" in values) {
      const preview = await this.deposits.preview(auth, { ...values, page: 1, pageSize: 100 }, tx);
      if (!preview.canGenerate) throw new ConflictException("请先核对押金到期日和合同状态");
      if (!preview.createCount) throw new ConflictException("押金账单已生成或无需生成");
      if (preview.items.length !== preview.total)
        throw new ConflictException("请在账单管理核对完整押金计划");
      const { items, version, createCount, createTotals } = preview;
      return { values, context: { items, version, createCount, createTotals } };
    }
    const preview = await this.periods.previewForChat(auth, values, tx);
    if (!preview.canConfirm)
      throw new ConflictException(`出账前请补齐 ${preview.missingFields.join("、")}`);
    const { version, dueDate, amountMinor, currencyCode, lines, period, baselineReadings } =
      preview;
    return {
      values,
      context: { version, dueDate, amountMinor, currencyCode, lines, period, baselineReadings },
    };
  }
  async execute(
    auth: AuthContext,
    action: BillAction,
    input: Record<string, unknown>,
    tx: AppDbTransaction,
    context: Record<string, unknown>,
    idempotencyKey: string,
  ) {
    const data = { ...input, expectedVersion: context.version, idempotencyKey };
    if (action === "bill.void")
      return (await this.voids.void(auth, voidRentalPeriodBillSchema.parse(data), tx)).id;
    if (action === "bill.deposit") {
      const result = await this.deposits.generate(auth, generateBillsSchema.parse(data), tx);
      if (!result.generationId) throw new ConflictException("没有可生成的押金账单");
      return result.generationId;
    }
    const dto = generateRentalPeriodBillSchema.parse({
      ...data,
      dueDate: context.dueDate,
      readings: input.readings ?? [],
    });
    return (await this.periods.generate(auth, dto, tx)).id;
  }
}
