import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type {
  PersonalEntry,
  PersonalEntryListQuery,
  PersonalEntryListResponse,
} from "@xpense/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { AppDb, AppDbTransaction } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";
import { personalEntries as entries } from "../../db/schema/personal-bookkeeping.js";

export type PersonalEntryRow = typeof entries.$inferSelect;
export type PersonalEntryWrite = Pick<
  PersonalEntryRow,
  "kind" | "amountMinor" | "categoryKey" | "occurredOn" | "note" | "originalEntryId"
>;
const scope = (userId: string, id: string) =>
  and(eq(entries.userId, userId), eq(entries.id, id), isNull(entries.deletedAt));
export function presentPersonalEntry(row: PersonalEntryRow, refunded = 0): PersonalEntry {
  return {
    id: row.id,
    kind: row.kind,
    amountMinor: row.amountMinor,
    currencyCode: row.currencyCode,
    categoryKey: row.categoryKey,
    occurredOn: row.occurredOn,
    note: row.note,
    originalEntryId: row.originalEntryId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    refundedMinor: row.kind === "expense" ? refunded : null,
    refundableMinor: row.kind === "expense" ? row.amountMinor - refunded : null,
  };
}
@Injectable()
export class PersonalEntriesRepository {
  constructor(@Inject(DB) private readonly db: AppDb) {}
  /** 一个参数化 CTE 同时返回总数、分页行与全部关联退款，避免分页快照偏差。 */
  async list(
    userId: string,
    query: PersonalEntryListQuery & { page: number; pageSize: number },
  ): Promise<PersonalEntryListResponse> {
    const conditions = [sql`e.user_id = ${userId}`, sql`e.deleted_at IS NULL`];
    if (query.id) conditions.push(sql`e.id = ${query.id}::uuid`);
    if (query.dateFrom) conditions.push(sql`e.occurred_on >= ${query.dateFrom}::date`);
    if (query.dateTo) conditions.push(sql`e.occurred_on <= ${query.dateTo}::date`);
    if (query.kind) conditions.push(sql`e.kind = ${query.kind}`);
    if (query.categoryKey) conditions.push(sql`e.category_key = ${query.categoryKey}`);
    if (query.originalEntryId)
      conditions.push(sql`e.original_entry_id = ${query.originalEntryId}::uuid`);
    const result = await this.db.execute(sql`WITH filtered AS (
   SELECT e.* FROM personal_entries e WHERE ${sql.join(conditions, sql` AND `)}
  ), page_rows AS (SELECT * FROM filtered ORDER BY occurred_on DESC, created_at DESC, id DESC LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize})
  SELECT (SELECT count(*)::integer FROM filtered) AS total,
   ${query.originalEntryId ? sql`EXISTS (SELECT 1 FROM personal_entries WHERE user_id=${userId} AND id=${query.originalEntryId}::uuid AND kind='expense' AND deleted_at IS NULL)` : sql`true`} AS "originalValid",
   COALESCE((SELECT json_agg(json_build_object(
    'id',p.id,'kind',p.kind,'amountMinor',p.amount_minor,'currencyCode',p.currency_code,'categoryKey',p.category_key,
    'occurredOn',p.occurred_on,'note',p.note,'originalEntryId',p.original_entry_id,'createdAt',p.created_at,'updatedAt',p.updated_at,
    'refundedMinor',CASE WHEN p.kind='expense' THEN COALESCE(r.amount,0) END,
    'refundableMinor',CASE WHEN p.kind='expense' THEN p.amount_minor-COALESCE(r.amount,0) END
   ) ORDER BY p.occurred_on DESC,p.created_at DESC,p.id DESC) FROM page_rows p
   LEFT JOIN LATERAL (SELECT sum(amount_minor) AS amount FROM personal_entries WHERE user_id=${userId} AND original_entry_id=p.id AND kind='refund' AND deleted_at IS NULL) r ON true),'[]'::json) AS items`);
    const row = result[0] as unknown as {
      total: number;
      items: PersonalEntry[];
      originalValid: boolean;
    };
    if (!row.originalValid)
      throw new NotFoundException({ code: "NOT_FOUND", message: "记录不存在" });
    return { items: row.items, total: row.total, page: query.page, pageSize: query.pageSize };
  }
  async find(
    userId: string,
    id: string,
    tx: AppDbTransaction,
    lock = false,
  ): Promise<PersonalEntryRow | null> {
    const query = tx.select().from(entries).where(scope(userId, id));
    const rows = await (lock ? query.for("update") : query);
    return rows[0] ?? null;
  }
  async refunded(userId: string, id: string, tx: AppDbTransaction): Promise<number> {
    const [row] = await tx
      .select({ total: sql<string>`COALESCE(sum(${entries.amountMinor}),0)::text` })
      .from(entries)
      .where(
        and(
          eq(entries.userId, userId),
          eq(entries.originalEntryId, id),
          eq(entries.kind, "refund"),
          isNull(entries.deletedAt),
        ),
      );
    return Number(row?.total ?? "0");
  }
  async create(
    userId: string,
    input: PersonalEntryWrite,
    tx: AppDbTransaction,
  ): Promise<PersonalEntryRow> {
    const [row] = await tx
      .insert(entries)
      .values({ ...input, userId, currencyCode: "CNY" })
      .returning();
    if (!row) throw new Error("个人记录写入失败");
    return row;
  }
  async update(
    userId: string,
    id: string,
    input: PersonalEntryWrite,
    tx: AppDbTransaction,
  ): Promise<PersonalEntryRow | null> {
    const [row] = await tx
      .update(entries)
      .set({ ...input, updatedAt: new Date() })
      .where(scope(userId, id))
      .returning();
    return row ?? null;
  }
  async softDelete(
    userId: string,
    id: string,
    tx: AppDbTransaction,
  ): Promise<{ id: string } | null> {
    const [row] = await tx
      .update(entries)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(scope(userId, id))
      .returning({ id: entries.id });
    return row ?? null;
  }
}
