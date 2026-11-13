import { randomUUID } from "node:crypto";
import type { AppDbTransaction } from "../db/db.module.js";
import {
  type PersonalEntryRow,
  type PersonalEntryWrite,
  presentPersonalEntry,
} from "../modules/personal-bookkeeping/personal-entries.repository.js";

/** HTTP/service 测试存储替身；并发与 SQL 正确性由隔离 PostgreSQL 测试覆盖。 */
export function createPersonalBookkeepingFixture() {
  const rows = new Map<string, PersonalEntryRow>();
  const find = async (userId: string, id: string) => {
    const row = rows.get(id);
    return row?.userId === userId && !row.deletedAt ? row : null;
  };
  const refunded = async (userId: string, id: string) =>
    [...rows.values()]
      .filter((r) => r.userId === userId && r.originalEntryId === id && !r.deletedAt)
      .reduce((sum, r) => sum + r.amountMinor, 0);
  const repository = {
    find,
    refunded,
    create: async (userId: string, input: PersonalEntryWrite) => {
      const row = {
        ...input,
        id: randomUUID(),
        userId,
        currencyCode: "CNY" as const,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };
      rows.set(row.id, row);
      return row;
    },
    update: async (userId: string, id: string, input: PersonalEntryWrite) => {
      const row = await find(userId, id);
      if (!row) return null;
      const updated = { ...row, ...input, updatedAt: new Date() };
      rows.set(id, updated);
      return updated;
    },
    softDelete: async (userId: string, id: string) => {
      const row = await find(userId, id);
      if (!row) return null;
      rows.set(id, { ...row, deletedAt: new Date() });
      return { id };
    },
    list: async (userId: string, query: { page: number; pageSize: number }) => {
      const owned = [...rows.values()].filter((r) => r.userId === userId && !r.deletedAt);
      return {
        items: await Promise.all(
          owned
            .slice((query.page - 1) * query.pageSize, query.page * query.pageSize)
            .map(async (r) => presentPersonalEntry(r, await refunded(userId, r.id))),
        ),
        total: owned.length,
        ...query,
      };
    },
  };
  const transactions = {
    run: async <T>(fn: (tx: AppDbTransaction) => Promise<T>) => {
      const before = structuredClone(rows);
      try {
        return await fn({} as AppDbTransaction);
      } catch (error) {
        rows.clear();
        for (const [id, row] of before) rows.set(id, row);
        throw error;
      }
    },
  };
  return { rows, repository, transactions };
}
