import { z } from "zod";
import type { BillsService } from "../rental/bills.service.js";
import type { BillsReadService } from "../rental/bills-read.service.js";
import { billDetailSchema } from "../rental/dto/bill-detail.dto.js";
import { contractCalendarDateSchema } from "../rental/dto/create-contract.dto.js";
import { listBillsSchema } from "../rental/dto/list-bills.dto.js";
import { previewBillsSchema } from "../rental/dto/preview-bills.dto.js";
import { optionalRentalMeterReadingsSchema } from "../rental/dto/rental-meters.dto.js";
import { periodBillContextSchema } from "../rental/dto/rental-period-bills.dto.js";
import type { PeriodBillsService } from "../rental/period-bills.service.js";
import {
  projectBillDetail,
  projectBillPage,
  projectDepositPreview,
  projectPeriodBillContext,
  projectPeriodBillPreview,
} from "./rental-bill-tool-projections.js";
import { defineRentalTool, requireOrganizationAuthContext } from "./rental-tool-access.js";
import { normalizeRentalListInput, rentalListKeyword } from "./rental-tool-input.js";

const listBillsInput = z.strictObject({
  contractId: z.string().uuid().optional(),
  propertyId: z.string().uuid().optional(),
  keyword: rentalListKeyword,
  type: listBillsSchema.shape.type,
  status: listBillsSchema.shape.status,
  dueDateFrom: contractCalendarDateSchema.optional(),
  dueDateTo: contractCalendarDateSchema.optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(20).default(10),
});
const depositPreviewInput = z
  .strictObject({
    contractId: z.string().uuid(),
    depositDueDates: z.record(z.string().min(1).max(200), contractCalendarDateSchema).default({}),
    expectedVersion: z.string().min(1).max(200).optional(),
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(20).default(10),
  })
  .superRefine((input, issueContext) => {
    if (input.page > 1 && !input.expectedVersion) {
      issueContext.addIssue({ code: "custom", message: "后续预览页需要原计划版本" });
    }
  });
const previewPeriodInput = z.strictObject({
  contractId: z.string().uuid(),
  period: z.union([
    z.literal("next"),
    z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/),
    contractCalendarDateSchema,
  ]),
  dueDate: contractCalendarDateSchema.optional(),
  readings: optionalRentalMeterReadingsSchema.optional(),
  baselineReadings: optionalRentalMeterReadingsSchema.optional(),
});

type RentalBillToolServices = {
  reads: Pick<BillsReadService, "list" | "detail">;
  deposits: Pick<BillsService, "preview">;
  periods: Pick<PeriodBillsService, "context" | "previewForChat">;
};

/** 账单聊天工具复用租赁服务的筛选、汇总、权限与预览版本规则。 */
export function createRentalBillTools({ reads, deposits, periods }: RentalBillToolServices) {
  return [
    defineRentalTool({
      name: "list_bills",
      description: "按合同、房产、账期、类型或到期日查询当前组织的账单和待收汇总。",
      inputSchema: listBillsInput,
      requiredPermissions: ["rental_bills:read"],
      execute: async (context, input) => {
        const dto = listBillsSchema.parse(normalizeRentalListInput(input));
        return projectBillPage(await reads.list(requireOrganizationAuthContext(context), dto));
      },
    }),
    defineRentalTool({
      name: "get_bill",
      description: "按已知账单标识读取当前组织可见的账单明细。",
      inputSchema: billDetailSchema,
      requiredPermissions: ["rental_bills:read"],
      execute: async (context, input) => {
        const bill = await reads.detail(requireOrganizationAuthContext(context), input);
        return projectBillDetail(bill);
      },
    }),
    defineRentalTool({
      name: "preview_deposits",
      description: "只读预览合同押金账单，区分已有与预计新增，并返回到期日缺项。",
      inputSchema: depositPreviewInput,
      requiredPermissions: ["rental_contracts:read", "rental_bills:read", "rental_bills:generate"],
      execute: async (context, input) => {
        const dto = previewBillsSchema.parse({ ...input, scope: "deposits" });
        return projectDepositPreview(
          await deposits.preview(requireOrganizationAuthContext(context), dto),
        );
      },
    }),
    defineRentalTool({
      name: "get_period_bill_context",
      description: "读取合同候选账期、下一期、默认读数和需要补齐的项目。",
      inputSchema: periodBillContextSchema,
      requiredPermissions: [
        "rental_contracts:read",
        "rental_bills:read",
        "rental_period_bills:generate",
      ],
      execute: async (context, input) => {
        const result = await periods.context(requireOrganizationAuthContext(context), input);
        return projectPeriodBillContext(result);
      },
    }),
    defineRentalTool({
      name: "preview_period_bill",
      description: "按下一期或指定日历月份只读预览周期账单；金额和费用由租赁服务计算。",
      inputSchema: previewPeriodInput,
      requiredPermissions: [
        "rental_contracts:read",
        "rental_bills:read",
        "rental_period_bills:generate",
      ],
      execute: async (context, input) => {
        const auth = requireOrganizationAuthContext(context);
        const billContext = await periods.context(auth, { contractId: input.contractId });
        const selection = selectBillingPeriod(billContext, input.period);
        if (selection.status !== "selected") return selection;
        if (
          input.baselineReadings?.length &&
          (!selection.billingStart ||
            selection.period.periodStart === billContext.nextPeriod?.periodStart)
        ) {
          return {
            status: "baseline_not_applicable",
            message: "当前账期不需要重新提供期初读数，请只提供本期水电读数。",
            period: selection.period,
          };
        }
        const preview = await periods.previewForChat(auth, {
          contractId: input.contractId,
          periodStart: selection.period.periodStart,
          ...(input.dueDate ? { dueDate: input.dueDate } : {}),
          ...(input.readings ? { readings: input.readings } : {}),
          ...(selection.billingStart
            ? {
                billingStart: {
                  firstPeriodStart: selection.period.periodStart,
                  baselineReadings: input.baselineReadings ?? [],
                },
              }
            : {}),
          extraFees: [],
        });
        return projectPeriodBillPreview(preview);
      },
    }),
  ];
}

function selectBillingPeriod(
  context: Awaited<ReturnType<PeriodBillsService["context"]>>,
  requestedPeriod: string,
):
  | {
      status: "selected";
      period: { periodStart: string; periodEnd: string };
      billingStart: boolean;
    }
  | {
      status: "no_period_available";
      selectablePeriods: typeof context.selectablePeriods;
      hasMorePeriods: boolean;
    }
  | {
      status: "needs_clarification";
      requestedPeriod: string;
      candidates: typeof context.selectablePeriods;
      hasMorePeriods: boolean;
    }
  | {
      status: "period_unavailable";
      requestedPeriod: string;
      selectablePeriods: typeof context.selectablePeriods;
      hasMorePeriods: boolean;
    } {
  if (requestedPeriod === "next") {
    if (!context.nextPeriod) {
      return {
        status: "no_period_available",
        selectablePeriods: context.selectablePeriods.slice(0, 20),
        hasMorePeriods: context.selectablePeriods.length > 20,
      };
    }
    return { status: "selected", period: context.nextPeriod, billingStart: false };
  }

  const matchesRequest = (periodStart: string) =>
    periodStart === requestedPeriod ||
    (/^\d{4}-\d{2}$/.test(requestedPeriod) && periodStart.startsWith(requestedPeriod));
  const candidates = context.canSelectBillingStart
    ? context.selectablePeriods.filter(({ periodStart }) => matchesRequest(periodStart))
    : context.nextPeriod && matchesRequest(context.nextPeriod.periodStart)
      ? [context.nextPeriod]
      : [];
  if (candidates.length > 1) {
    return {
      status: "needs_clarification",
      requestedPeriod,
      candidates: candidates.slice(0, 20),
      hasMorePeriods: candidates.length > 20,
    };
  }
  const period = candidates[0];
  if (!period) {
    const selectablePeriods = context.canSelectBillingStart
      ? context.selectablePeriods
      : context.nextPeriod
        ? [context.nextPeriod]
        : [];
    return {
      status: "period_unavailable",
      requestedPeriod,
      selectablePeriods: selectablePeriods.slice(0, 20),
      hasMorePeriods: selectablePeriods.length > 20,
    };
  }
  return {
    status: "selected",
    period,
    billingStart:
      context.canSelectBillingStart && period.periodStart !== context.nextPeriod?.periodStart,
  };
}
