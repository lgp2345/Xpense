import { fieldsFor, type PrintData, type RentalBillDetail, sceneFor } from "@xpense/shared";
import { amountText, amountUpper, empty } from "./amounts.js";
import { feeData } from "./fee-rows.js";

export type PrintContext = { printedBy: string; now: Date; timeZone: string };

function financialFields(bill: RentalBillDetail) {
  const { financial, currencyCode, settlementId } = bill;
  const outstanding = settlementId ? null : financial?.outstandingMinor;
  return {
    receivableAmount: amountText(bill.amountMinor),
    receivableAmountUpper: amountUpper(bill.amountMinor, currencyCode),
    receivedAmount: amountText(financial?.receivedMinor),
    receivedAmountUpper: amountUpper(financial?.receivedMinor, currencyCode),
    refundedAmount: amountText(financial?.refundedMinor),
    outstandingAmount: amountText(outstanding),
    outstandingAmountUpper: amountUpper(outstanding, currencyCode),
    refundableAmount: amountText(settlementId ? null : financial?.refundableMinor),
  };
}

/** 只读取出账快照和授权后的资金事实，业务日期本身不做跨时区转换。 */
export function buildBillData(bill: RentalBillDetail, ctx: PrintContext): PrintData {
  const { snapshot, periodStart, periodEnd } = bill;
  const { parties, spaces } = snapshot;
  const printDateTime = new Intl.DateTimeFormat("sv-SE", {
    timeZone: ctx.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(ctx.now);
  const tenantItems = parties.map((party, i) => ({
    rowNumber: String(i + 1),
    tenantName: party.name.trim() || empty,
    isPrimaryPayer: party.isPrimaryPayer ? "是" : "否",
  }));
  const spaceItems = spaces.map((space, i) => {
    const names = space.spacePath.map((node) => node.name);
    if (names.at(-1) !== space.spaceName) names.push(space.spaceName);
    return {
      rowNumber: String(i + 1),
      spaceName: space.spaceName.trim() || empty,
      spaceCode: space.spaceCode?.trim() || empty,
      spacePath: names.join(" / ") || empty,
    };
  });
  const fees = feeData(bill);
  const values: Record<string, string | null | undefined> = {
    ...fees.values,
    ...financialFields(bill),
    billNumber: bill.billNumber,
    dueDate: bill.dueDate,
    currencyCode: bill.currencyCode,
    billNote: snapshot.note,
    propertyName: snapshot.propertyName,
    contractNumber: snapshot.contractNumber,
    periodStart,
    periodEnd,
    billingPeriod: periodStart && periodEnd ? `${periodStart} 至 ${periodEnd}` : empty,
    primaryPayerName: parties.find((p) => p.isPrimaryPayer)?.name,
    tenantNames: tenantItems.map((p) => p.tenantName).join("、"),
    tenantCount: String(parties.length),
    spaceNames: spaceItems.map((s) => s.spaceName).join("、"),
    spaceCodes: spaceItems.map((s) => s.spaceCode).join("、"),
    spacePaths: spaceItems.map((s) => s.spacePath).join("、"),
    spaceCount: String(spaces.length),
    printedBy: ctx.printedBy,
    printDateTime,
    printDate: printDateTime.slice(0, 10),
  };
  const result: PrintData = { tables: { ...fees.tables, tenantItems, spaceItems }, values: {} };
  for (const field of fieldsFor(sceneFor(bill.type))) {
    if (field.type !== "table") result.values[field.code] = values[field.code]?.trim() || empty;
  }
  return result;
}
