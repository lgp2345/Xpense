import { NotFoundException } from "@nestjs/common";
import { z } from "zod";
import type { SnapshotInput } from "./chat-snapshot.repository.js";

export type ObjectRef = { kind: string; id: string; propertyId?: string };
export type SnapshotRow = {
  ref: ObjectRef;
  cells: string[];
  amount?: { currency: string; minor: number | string };
};

/** 仅对完整输入汇总。领域分页结果应直接使用服务端汇总，不能按当前页推算。 */
export function captureRows(rows: SnapshotRow[], total = rows.length) {
  const totals = new Map<string, bigint>();
  if (total === rows.length)
    for (const { amount } of rows) {
      if (amount)
        totals.set(amount.currency, (totals.get(amount.currency) ?? 0n) + BigInt(amount.minor));
    }
  return {
    total,
    truncated: total > 500 || total > rows.length,
    rows: rows.slice(0, 500).map(({ ref, cells }) => ({ ref, cells })),
    totals: Object.fromEntries([...totals].map(([key, value]) => [key, value.toString()])),
  };
}
export function referenceAt(rows: readonly SnapshotRow[], ordinal: number): ObjectRef {
  const row = rows[ordinal - 1];
  if (!row) throw new NotFoundException("该序号未保存在历史结果中，请重新查询");
  return row.ref;
}

const pageInfo = z.object({
  total: z.int().nonnegative(),
  page: z.int().positive(),
  pageSize: z.int().positive(),
});
const filters = z.object({
  keyword: z.string().optional(),
  type: z.string().optional(),
  propertyId: z.string().optional(),
  leaseStatus: z.string().optional(),
  isEffectivelyActive: z.boolean().optional(),
});
const spaces = pageInfo.extend({
  items: z.array(
    z.object({
      id: z.string(),
      propertyId: z.string(),
      propertyName: z.string().optional(),
      path: z.array(z.object({ name: z.string() })),
    }),
  ),
});
const properties = pageInfo.extend({
  items: z.array(z.object({ id: z.string(), name: z.string() })),
});
export function projectRentalSnapshot(
  source: string,
  input: unknown,
  content: unknown,
): SnapshotInput | undefined {
  if (!["list_properties", "search_spaces", "list_available_spaces"].includes(source)) return;
  const selected = filters.parse(input);
  const { page, pageSize, total } = pageInfo.parse(content);
  const args = { source, filters: { ...selected, page, pageSize }, total };
  if (source === "list_properties") {
    return {
      ...args,
      columns: ["房产"],
      rows: properties
        .parse(content)
        .items.map((p) => ({ ref: { kind: "property", id: p.id }, cells: [p.name] })),
    };
  }
  return {
    ...args,
    columns: ["空间路径"],
    rows: spaces.parse(content).items.map((s) => ({
      ref: { kind: "space", id: s.id, propertyId: s.propertyId },
      cells: [[s.propertyName, ...s.path.map((node) => node.name)].filter(Boolean).join(" / ")],
    })),
  };
}
