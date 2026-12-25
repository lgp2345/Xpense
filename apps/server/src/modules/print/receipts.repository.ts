import { Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import { printReceipts } from "../../db/schema.js";
import { readBillReceipt } from "./document-types/receipt/receipt-source.js";

@Injectable()
export class ReceiptsRepository {
  readonly source = readBillReceipt;
  async find(tx: Tx, org: string, id: string) {
    const [row] = await tx
      .select({ id: printReceipts.id, document: printReceipts.document })
      .from(printReceipts)
      .where(and(eq(printReceipts.organizationId, org), eq(printReceipts.receiptId, id)))
      .limit(1);
    return row;
  }
  async save(tx: Tx, record: typeof printReceipts.$inferInsert) {
    const [row] = await tx.insert(printReceipts).values(record).returning({ id: printReceipts.id });
    if (!row) throw new Error("保存收款单失败");
    return row;
  }
}
