import { and, eq } from "drizzle-orm";
import type { AppDbExecutor } from "../../../../db/db.module.js";
import {
  rentalBills as bills,
  rentalCashEntries as cash,
  rentalBillLines as items,
} from "../../../../db/schema.js";

/** 调用方先验证账单读取权限，确认出单时在持锁事务中重读。 */
export async function readBillReceipt(tx: AppDbExecutor, organizationId: string, id: string) {
  const [row] = await tx
    .select({
      id: cash.id,
      receiptNumber: cash.receiptNumber,
      amountMinor: cash.amountMinor,
      occurredOn: cash.occurredOn,
      revokedAt: cash.revokedAt,
      billId: bills.id,
      contractId: bills.contractId,
      propertyId: bills.propertyId,
      propertyName: bills.propertyName,
      currencyCode: bills.currencyCode,
      dueMinor: bills.amountMinor,
      snapshot: bills.snapshot,
    })
    .from(cash)
    .innerJoin(
      bills,
      and(
        eq(bills.organizationId, cash.organizationId),
        eq(bills.contractId, cash.contractId),
        eq(bills.id, cash.billId),
      ),
    )
    .where(
      and(
        eq(cash.organizationId, organizationId),
        id.startsWith("RC-") ? eq(cash.receiptNumber, id) : eq(cash.id, id),
        eq(cash.kind, "receipt"),
      ),
    )
    .limit(1);
  if (!row) return null;
  if (!row.receiptNumber) throw new Error("收款流水号缺失");
  const lines = await tx
    .select({
      label: items.label,
      periodStart: items.periodStart,
      periodEnd: items.periodEnd,
      amountMinor: items.amountMinor,
    })
    .from(items)
    .where(
      and(
        eq(items.organizationId, organizationId),
        eq(items.contractId, row.contractId),
        eq(items.billId, row.billId),
      ),
    )
    .orderBy(items.sortOrder);
  const { snapshot, ...receipt } = row;
  return { ...receipt, receiptNumber: row.receiptNumber, spaces: snapshot.spaces, lines };
}
