import type { RentalBillDetail } from "@xpense/shared";
import { chargeLine } from "../modules/rental/period-charge.rules.js";
import { rentalBillingDetail, rentalBillingSource } from "./rental-billing-fixtures.js";

export function printBill(type: "period" | "deposit" = "period", gate = false): RentalBillDetail {
  const source = rentalBillingSource({ propertyName: "幸福公寓", contractNumber: "HT-001" });
  const period = type === "period";
  const periodStart = period ? "2026-12-01" : null;
  const periodEnd = period ? "2026-12-31" : null;
  const amountMinor = period ? 245000 : gate ? 10000 : 400000;
  const bill = rentalBillingDetail(source, {
    type,
    sourceKey: gate ? "gate" : type,
    periodStart,
    periodEnd,
    effectiveEnd: periodEnd,
    dueDate: "2026-12-31",
    depositSourceId: null,
    depositSnapshot: null,
    amountMinor,
    lines: period
      ? [
          chargeLine({
            kind: "rent_period",
            label: "房租",
            amountMinor: 200000,
            periodStart,
            periodEnd,
            referenceStart: periodStart,
            referenceEnd: periodEnd,
            coveredDays: 31,
            referenceDays: 31,
            baseRentAmountMinor: 200000,
          }),
          chargeLine({
            kind: "water",
            label: "水费",
            amountMinor: 5000,
            sortOrder: 1,
            feeSnapshot: {
              kind: "water",
              startReadingId: "water-start",
              endReadingId: "water-end",
              startReading: "100",
              endReading: "110",
              unitPrice: "5",
              overrideReason: null,
            },
          }),
          chargeLine({
            kind: "electricity",
            label: "电费",
            amountMinor: 30000,
            sortOrder: 2,
            feeSnapshot: {
              kind: "electricity",
              startReadingId: "power-start",
              endReadingId: "power-end",
              startReading: "200",
              endReading: "400",
              unitPrice: "1.50",
              overrideReason: null,
            },
          }),
          chargeLine({
            kind: "fixed_fee",
            label: "物业费",
            amountMinor: 10000,
            sortOrder: 3,
            feeSnapshot: {
              kind: "fixed_fee",
              feeId: "fixed-id",
              calculationMode: "full_period",
              periodAmountMinor: 10000,
              overrideReason: null,
            },
          }),
        ]
      : [chargeLine({ kind: "deposit", label: gate ? "门禁押金" : "租赁押金", amountMinor })],
  });
  bill.billNumber = period ? "ZD-001" : gate ? "YJ-002" : "YJ-001";
  bill.snapshot.parties = [{ tenantId: "private-tenant", name: "张三", isPrimaryPayer: true }];
  bill.snapshot.spaces = (period ? ["301", "302"] : ["301"]).map((name, i) => ({
    spaceId: name,
    spaceName: name,
    spaceCode: `A${name}`,
    spacePath: [{ id: "building", name: "A 栋" }, ...(i ? [] : [{ id: name, name }])],
    rentAllocationMinor: null,
  }));
  const receivedMinor = period ? 100000 : 0;
  bill.financial = {
    receivedMinor,
    refundedMinor: 0,
    netReceivedMinor: receivedMinor,
    outstandingMinor: amountMinor - receivedMinor,
    refundableMinor: 0,
    state: period ? "partial" : "unpaid",
    overdue: false,
    version: "private-version",
  };
  return bill;
}
