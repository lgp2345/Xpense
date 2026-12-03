import type {
  RentalBillDetail,
  RentalBillPage,
  RentalBillPreview,
  RentalBillSummary,
  RentalPeriodBillContext,
} from "@xpense/shared";
import type { PeriodBillsService } from "../rental/period-bills.service.js";

/** 列表只投影账单业务摘要与已按币种计算的财务汇总。 */
export function projectBillPage(page: RentalBillPage) {
  return {
    items: page.items.map(projectBillSummary),
    total: page.total,
    page: page.page,
    pageSize: page.pageSize,
    totals: page.totals,
    coverage: page.coverage,
  };
}

/** 详情不带入账单快照中的承租人、身份证明或其他个人资料。 */
export function projectBillDetail(bill: RentalBillDetail) {
  return {
    ...projectBillSummary(bill),
    lines: bill.lines.map(({ kind, label, amountMinor, periodStart, periodEnd }) => ({
      kind,
      label,
      amountMinor,
      periodStart,
      periodEnd,
    })),
    history: bill.history.map(projectBillSummary),
    version: bill.version,
  };
}

/** 押金预览保留分页、版本、缺失到期日及已有/新增差异。 */
export function projectDepositPreview(preview: RentalBillPreview) {
  return {
    items: preview.items.map(
      ({
        currencyCode,
        type,
        sourceKey,
        periodStart,
        periodEnd,
        effectiveEnd,
        dueDate,
        amountMinor,
        lines,
        disposition,
        existingBillId,
      }) => ({
        currencyCode,
        type,
        sourceKey,
        periodStart,
        periodEnd,
        effectiveEnd,
        dueDate,
        amountMinor,
        lines: lines.map(({ kind, label, amountMinor: lineAmount }) => ({
          kind,
          label,
          amountMinor: lineAmount,
        })),
        disposition,
        existingBillId,
      }),
    ),
    total: preview.total,
    page: preview.page,
    pageSize: preview.pageSize,
    version: preview.version,
    createCount: preview.createCount,
    existingCount: preview.existingCount,
    totals: preview.totals,
    createTotals: preview.createTotals,
    missingDepositSourceKeys: preview.missingDepositSourceKeys,
    depositInputs: preview.depositInputs,
    terminationReference: preview.terminationReference,
  };
}

/** 周期账期候选截断为 20 项并显式指出是否还有候选。 */
export function projectPeriodBillContext(context: RentalPeriodBillContext) {
  const selectablePeriods = context.selectablePeriods.slice(0, 20);
  return {
    version: context.version,
    billingStart: context.billingStart,
    canSelectBillingStart: context.canSelectBillingStart,
    nextPeriod: context.nextPeriod,
    defaultDueDate: context.defaultDueDate,
    defaults: context.defaults,
    baselineReadings: context.baselineReadings,
    defaultReadings: context.defaultReadings,
    selectablePeriods,
    hasMorePeriods: context.selectablePeriods.length > selectablePeriods.length,
    missingFields: context.missingFields,
  };
}

/** 缺少输入时不暴露服务端计算出的部分总额，避免误报最终应收。 */
export function projectPeriodBillPreview(
  preview: Awaited<ReturnType<PeriodBillsService["previewForChat"]>>,
) {
  return {
    status: "preview" as const,
    amountStatus:
      preview.missingFields.length === 0 ? ("complete" as const) : ("incomplete" as const),
    currencyCode: preview.currencyCode,
    period: preview.period,
    dueDate: preview.dueDate,
    baselineReadings: preview.baselineReadings,
    defaultReadings: preview.defaultReadings,
    defaults: preview.defaults,
    lines: preview.lines.map(({ kind, label, amountMinor, periodStart, periodEnd }) => ({
      kind,
      label,
      amountMinor,
      periodStart,
      periodEnd,
    })),
    ...(preview.missingFields.length === 0 ? { amountMinor: preview.amountMinor } : {}),
    missingFields: preview.missingFields,
    canConfirm: preview.canConfirm,
  };
}

function projectBillSummary(bill: RentalBillSummary) {
  return {
    id: bill.id,
    billNumber: bill.billNumber,
    contractId: bill.contractId,
    contractNumber: bill.contractNumber,
    propertyId: bill.propertyId,
    propertyName: bill.propertyName,
    currencyCode: bill.currencyCode,
    type: bill.type,
    status: bill.status,
    sourceKey: bill.sourceKey,
    periodStart: bill.periodStart,
    periodEnd: bill.periodEnd,
    effectiveEnd: bill.effectiveEnd,
    dueDate: bill.dueDate,
    amountMinor: bill.amountMinor,
    dueState: bill.dueState,
    createdAt: bill.createdAt,
    financial: bill.financial,
  };
}
