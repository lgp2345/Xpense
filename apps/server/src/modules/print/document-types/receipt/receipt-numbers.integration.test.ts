import { expect, it } from "vitest";
import { rentalTestDatabaseUrl } from "../../../../test/rental-postgres-corpus.js";
import { insertRentalPostgresFixture } from "../../../../test/rental-postgres-fixtures.js";
import { withRentalPostgres } from "../../../../test/rental-postgres-harness.js";
import { readBillReceipt } from "./receipt-source.js";

const url = rentalTestDatabaseUrl(process.env);

it.skipIf(!url)(
  "旧收款按日期补号，撤销不回收，退款不占号，跨年重置，并发取号唯一",
  async () => {
    if (!url) throw new Error("缺少隔离数据库");
    await withRentalPostgres(url, async ({ client, db, applyMigrations, connect }) => {
      await applyMigrations("20261213045251_chat_trace");
      const f = await insertRentalPostgresFixture(db, false);
      const add = async (date: string, kind = "receipt", sql = client) => {
        const [result] = await sql<{ id: string }[]>`INSERT INTO rental_cash_entries
 (organization_id,contract_id,bill_id,kind,purpose,amount_minor,occurred_on,created_by_user_id)
 VALUES (${f.organizationId},${f.scope.contractId},${f.ids.january},${kind},${kind === "receipt" ? "bill_receipt" : "refund"},100,${date},${f.userId}) RETURNING id`;
        if (!result) throw new Error("未写入测试流水");
        return result.id;
      };
      const later = await add("2026-02-02");
      const earlier = await add("2026-01-01");
      await client`UPDATE rental_cash_entries SET revoked_at=now(), revoked_by_user_id=${f.userId}, revoke_reason='误登记' WHERE id=${earlier}`;
      await applyMigrations();
      const number = async (id: string) =>
        (await readBillReceipt(db, f.organizationId, id))?.receiptNumber;
      expect(await number(earlier)).toBe("RC-2026-000001");
      expect(await number(later)).toBe("RC-2026-000002");
      const refund = await add("2026-02-03", "refund");
      expect(await number(refund)).toBeUndefined();
      const second = await connect();
      const ids = await Promise.all([
        add("2026-02-04"),
        add("2026-02-04", "receipt", second.client),
      ]);
      expect((await Promise.all(ids.map(number))).sort()).toEqual([
        "RC-2026-000003",
        "RC-2026-000004",
      ]);
      expect(await number(await add("2027-01-01"))).toBe("RC-2027-000001");
    });
  },
  60000,
);
