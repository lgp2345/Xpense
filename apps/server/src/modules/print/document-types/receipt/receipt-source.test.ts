import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it, vi } from "vitest";
import { readBillReceipt } from "./receipt-source.js";

it("限定组织、流水、收款类型，找不到记录时不读取明细", async () => {
  const where = vi.fn().mockReturnValue({ limit: () => [] });
  const query = { innerJoin: () => query, where };
  const tx = { select: vi.fn(() => ({ from: () => query })) };
  expect(await readBillReceipt(tx as never, "org", "cash")).toBeNull();
  expect(new PgDialect().sqlToQuery(where.mock.calls[0]?.[0]).params).toEqual([
    "org",
    "cash",
    "receipt",
  ]);
  expect(tx.select).toHaveBeenCalledTimes(1);
});

it("账单明细按同组织、合同、账单读取并保留快照空间", async () => {
  const row = {
    id: "cash",
    receiptNumber: "RC-2026-000001",
    contractId: "contract",
    billId: "bill",
    snapshot: { spaces: [{ spaceName: "101" }], parties: [] },
  };
  const lines = [{ label: "房租", amountMinor: 200000 }];
  const where = vi
    .fn()
    .mockReturnValueOnce({ limit: () => [row] })
    .mockReturnValueOnce({ orderBy: () => lines });
  const query = { innerJoin: () => query, where };
  const tx = { select: () => ({ from: () => query }) };
  expect(await readBillReceipt(tx as never, "org", "cash")).toMatchObject({
    spaces: row.snapshot.spaces,
    lines,
    id: "cash",
    receiptNumber: "RC-2026-000001",
  });
  expect(new PgDialect().sqlToQuery(where.mock.calls[1]?.[0]).params).toEqual([
    "org",
    "contract",
    "bill",
  ]);
});

it("收款查询使用独立流水号列", async () => {
  const where = vi.fn().mockReturnValue({ limit: () => [] });
  const query = { innerJoin: () => query, where };
  const select = vi.fn(() => ({ from: () => query }));
  await readBillReceipt({ select } as never, "org", "cash");
  expect(select).toHaveBeenCalledWith(
    expect.objectContaining({ receiptNumber: expect.objectContaining({ name: "receipt_number" }) }),
  );
});
it("门店样例可按可见流水号读取，仍受组织与收款类型限定", async () => {
  const where = vi.fn().mockReturnValue({ limit: () => [] });
  const query = { innerJoin: () => query, where };
  await readBillReceipt(
    { select: () => ({ from: () => query }) } as never,
    "org",
    "RC-2026-000001",
  );
  const sql = new PgDialect().sqlToQuery(where.mock.calls[0]?.[0]);
  expect(sql.sql).toContain('"receipt_number"');
  expect(sql.params).toEqual(["org", "RC-2026-000001", "receipt"]);
});
