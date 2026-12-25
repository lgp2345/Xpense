import type { ReceiptData } from "@xpense/shared";
export function sample(count: number): ReceiptData {
  return {
    receiptNumber: "RC-2026-000001",
    occurredOn: "2026-12-25",
    propertyName: "锦园公寓",
    room: "三号楼二层201室",
    currencyCode: "CNY",
    dueMinor: 300000,
    paidMinor: 100000,
    creator: null,
    lines: Array.from({ length: count }, (_, i) => ({
      label: i === 0 ? "租金" : `费用示例 ${i}`,
      periodStart: "2026-12-15",
      periodEnd: "2027-01-14",
      amountMinor: i === 0 ? 300000 : 0,
    })),
  };
}
