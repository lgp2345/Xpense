import { expect, it } from "vitest";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDb } from "../../db/db.module.js";
import { rentalCashEntries } from "../../db/schema.js";
import { rentalTestDatabaseUrl } from "../../test/rental-postgres-corpus.js";
import { insertRentalPostgresFixture } from "../../test/rental-postgres-fixtures.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { AccessRepository } from "../iam/access.repository.js";
import { AccessService } from "../iam/access.service.js";
import { PrintRepository } from "./print.repository.js";
import { ReceiptsRepository } from "./receipts.repository.js";
import { ReceiptsService } from "./receipts.service.js";
import { TemplatesService } from "./templates.service.js";

const url = rentalTestDatabaseUrl(process.env);
function services(db: AppDb) {
  const transactions = new DatabaseTransactionService(db);
  const access = new AccessService(new AccessRepository(db));
  const repo = new PrintRepository();
  return {
    templates: new TemplatesService(transactions, repo, access),
    receipts: new ReceiptsService(transactions, repo, new ReceiptsRepository(), access),
  };
}
it.skipIf(!url)(
  "两个独立连接确认同笔收款仅写一张，停用后仍可按首次快照补打",
  async () => {
    if (!url) throw new Error("需要隔离数据库");
    await withRentalPostgres(url, async ({ applyMigrations, db, client, connect }) => {
      await applyMigrations();
      const f = await insertRentalPostgresFixture(db);
      const role = (...permissions: typeof f.auth.permissions) => ({
        ...f.auth,
        isSuperAdmin: false,
        permissions,
      });
      const editor = role(
        "print_templates:read",
        "print_templates:organization",
        "print_templates:edit",
      );
      const publisher = role(
        "print_templates:read",
        "print_templates:organization",
        "print_templates:publish",
      );
      const viewer = role("rental_properties:read", "rental_bills:read");
      const auth = role(
        ...viewer.permissions,
        "rental_receipts:print",
        "print_templates:read",
        "print_templates:property",
      );
      const a = services(db);
      const b = services((await connect()).db);
      const [receipt] = await db
        .insert(rentalCashEntries)
        .values({
          ...f.scope,
          billId: f.ids.january,
          kind: "receipt",
          purpose: "bill_receipt",
          amountMinor: 100,
          occurredOn: "2026-02-03",
          createdByUserId: f.userId,
        })
        .returning();
      const [base] = (await a.templates.run(editor, { action: "list", propertyId: null })).items;
      if (!receipt || !base) throw new Error("测试收款或基础模板缺失");
      expect(base.enabled).toBe(false);
      const config = {
        action: "configure",
        propertyId: null,
        id: base.id,
        key: "enabled",
      } as const;
      const enable = { ...config, revision: base.revision, value: true };
      await expect(a.templates.run(editor, enable)).rejects.toMatchObject({ status: 403 });
      await a.templates.run(publisher, enable);
      const sample = { action: "sample", receiptId: receipt.id, propertyId: f.propertyId } as const;
      expect((await a.receipts.run(auth, sample)).sample?.paidMinor).toBe(100);
      expect(() => a.receipts.run(viewer, sample)).toThrow();
      expect(() => a.templates.run(auth, { action: "list", propertyId: null })).toThrow();
      const input = { receiptId: receipt.id, templateId: base.id };
      const preview = await a.receipts.run(auth, { ...input, action: "preview" });
      if (!preview.token) throw new Error("缺少预览标识");
      const request = { ...input, action: "confirm", token: preview.token } as const;
      const [first, second] = await Promise.all([
        a.receipts.run(auth, request),
        b.receipts.run(auth, request),
      ]);
      expect(first.snapshotId).toBeTruthy();
      expect(first.snapshotId).toBe(second.snapshotId);
      expect(
        await client`select id from print_receipts where receipt_id=${receipt.id}`,
      ).toHaveLength(1);
      expect(
        (await a.receipts.run(viewer, { action: "status", receiptId: receipt.id })).snapshotId,
      ).toBe(first.snapshotId);
      expect(() => a.receipts.run(viewer, { action: "reprint", receiptId: receipt.id })).toThrow();
      await a.templates.run(publisher, { ...config, revision: base.revision + 1, value: false });
      await client`update rental_properties set name='更名后' where id=${f.propertyId}`;
      const reprint = await b.receipts.run(auth, { action: "reprint", receiptId: receipt.id });
      expect(reprint.document).toEqual(preview.document);
    });
  },
  60000,
);
