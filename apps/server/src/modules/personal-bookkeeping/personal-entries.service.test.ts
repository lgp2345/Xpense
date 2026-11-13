import { beforeEach, expect, it } from "vitest";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import type { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { createPersonalBookkeepingFixture } from "../../test/personal-bookkeeping-fixtures.js";
import type { PersonalEntriesRepository } from "./personal-entries.repository.js";
import { PersonalEntriesService } from "./personal-entries.service.js";

const auth = { userId: "a" } as SessionAuthContext;
let service: PersonalEntriesService;
beforeEach(() => {
  const f = createPersonalBookkeepingFixture();
  service = new PersonalEntriesService(
    f.repository as unknown as PersonalEntriesRepository,
    f.transactions as DatabaseTransactionService,
  );
});
const expense = () =>
  service.create(auth, {
    kind: "expense",
    categoryKey: "shopping",
    amountMinor: 50000,
    occurredOn: "2026-10-01",
  });
it("allows partial/multiple refunds, rejects over-refund and protects original", async () => {
  const original = await expense();
  const first = await service.create(auth, {
    kind: "refund",
    originalEntryId: original.id,
    amountMinor: 20000,
    occurredOn: "2026-11-01",
  });
  const second = await service.create(auth, {
    kind: "refund",
    originalEntryId: original.id,
    amountMinor: 30000,
    occurredOn: "2026-11-02",
  });
  await expect(
    service.create(auth, {
      kind: "refund",
      originalEntryId: original.id,
      amountMinor: 1,
      occurredOn: "2026-11-02",
    }),
  ).rejects.toThrow("退款金额超过可退金额");
  await expect(service.delete(auth, { id: original.id })).rejects.toThrow("存在有效退款");
  await expect(
    service.update(auth, {
      id: original.id,
      kind: "expense",
      categoryKey: "food",
      amountMinor: 50000,
      occurredOn: "2026-10-01",
    }),
  ).rejects.toThrow();
  await service.update(auth, {
    id: first.id,
    kind: "refund",
    amountMinor: 10000,
    occurredOn: "2026-12-01",
  });
  await service.delete(auth, { id: second.id });
  await service.delete(auth, { id: first.id });
  await expect(service.delete(auth, { id: original.id })).resolves.toEqual({ id: original.id });
  await expect(service.delete(auth, { id: original.id })).rejects.toThrow("记录不存在");
});
it("denies another owner even for administrators and forbids refund type changes", async () => {
  const original = await expense();
  await expect(
    service.delete({ userId: "b", isSuperAdmin: true } as unknown as SessionAuthContext, {
      id: original.id,
    }),
  ).rejects.toThrow("记录不存在");
  await expect(
    service.update(auth, {
      id: original.id,
      kind: "refund",
      amountMinor: 1,
      occurredOn: "2026-11-01",
    }),
  ).rejects.toThrow();
});
it("sanitizes database failures instead of returning financial SQL parameters", async () => {
  const f = createPersonalBookkeepingFixture();
  f.repository.create = async () => {
    throw new Error("query failed: secret personal note and amount");
  };
  const target = new PersonalEntriesService(
    f.repository as unknown as PersonalEntriesRepository,
    f.transactions as DatabaseTransactionService,
  );
  await expect(
    target.create(auth, {
      kind: "expense",
      categoryKey: "food",
      amountMinor: 1,
      occurredOn: "2026-11-01",
    }),
  ).rejects.toThrow("个人记账操作失败");
});
it("keeps refund dates independent, allows notes, and rejects lowering original below refunded", async () => {
  const original = await expense();
  const refund = await service.create(auth, {
    kind: "refund",
    originalEntryId: original.id,
    amountMinor: 20000,
    occurredOn: "2026-11-01",
  });
  await expect(
    service.update(auth, {
      id: original.id,
      kind: "expense",
      categoryKey: "shopping",
      amountMinor: 19999,
      occurredOn: "2026-09-01",
    }),
  ).rejects.toThrow("消费金额不能低于累计退款");
  expect(
    await service.update(auth, {
      id: original.id,
      kind: "expense",
      categoryKey: "shopping",
      amountMinor: 50000,
      occurredOn: "2026-12-01",
      note: "  更正  ",
    }),
  ).toMatchObject({ note: "更正", refundedMinor: 20000 });
  expect(
    await service.update(auth, {
      id: refund.id,
      kind: "refund",
      amountMinor: 50000,
      occurredOn: "2026-11-01",
    }),
  ).toMatchObject({ amountMinor: 50000, categoryKey: "shopping", originalEntryId: original.id });
  await service.delete(auth, { id: refund.id });
  await expect(
    service.update(auth, {
      id: refund.id,
      kind: "refund",
      amountMinor: 1,
      occurredOn: "2026-11-01",
    }),
  ).rejects.toThrow("记录不存在");
});
it("rejects income, refund and other-user targets without bypass", async () => {
  const income = await service.create(auth, {
    kind: "income",
    categoryKey: "salary",
    amountMinor: 10,
    occurredOn: "2026-11-01",
  });
  await expect(
    service.create(auth, {
      kind: "refund",
      originalEntryId: income.id,
      amountMinor: 1,
      occurredOn: "2026-11-01",
    }),
  ).rejects.toThrow("只能关联支出记录");
  const original = await expense();
  await expect(
    service.create({ userId: "b" } as SessionAuthContext, {
      kind: "refund",
      originalEntryId: original.id,
      amountMinor: 1,
      occurredOn: "2026-11-01",
    }),
  ).rejects.toThrow("记录不存在");
});
