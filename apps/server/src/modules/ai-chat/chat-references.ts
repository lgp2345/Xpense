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
function rowAt(rows: readonly SnapshotRow[], ordinal: number) {
  const row = rows[ordinal - 1];
  if (!row) throw new NotFoundException("该序号未保存在历史结果中，请重新查询");
  return row;
}

export function referenceAt(rows: readonly SnapshotRow[], ordinal: number): ObjectRef {
  return rowAt(rows, ordinal).ref;
}

/** 从已鉴权快照中仅提取用户选中的一行，保留列名以区分同名对象。 */
export function selectedRow(snapshot: Pick<SnapshotInput, "columns" | "rows">, ordinal: number) {
  const { ref, cells } = rowAt(snapshot.rows, ordinal);
  return { ref, fields: Object.fromEntries(snapshot.columns.map((name, i) => [name, cells[i]])) };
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
  if (Object.hasOwn(projections, source)) {
    const projection = projections[source];
    if (!projection) return;
    const { page, pageSize, total, items } = projectedPage.parse(content);
    const selected = queryFields.parse(input);
    const dates = resolvedDates.parse(content);

    return {
      source,
      total,
      filters: { ...selected, ...dates, page, pageSize },
      columns: Object.values(projection.columns),
      rows: items.map((item) => ({
        ref: { kind: projection.kind, id: item.id },
        cells: Object.keys(projection.columns).map((key) => displayCell(key, item[key])),
      })),
    };
  }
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

const queryFields = filters.extend({
  id: z.string().optional(),
  kind: z.string().optional(),
  categoryKey: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  originalEntryId: z.string().optional(),
  billId: z.string().optional(),
  settlementId: z.string().optional(),
  contractId: z.string().optional(),
  spaceId: z.string().optional(),
  status: z.string().optional(),
});
const resolvedDates = z.object({ dateFrom: z.string().optional(), dateTo: z.string().optional() });
const projectedPage = pageInfo.extend({ items: z.array(z.looseObject({ id: z.string() })) });
const cash = {
  kind: "cash",
  columns: { occurredOn: "日期", kind: "类型", amountMinor: "原币最小单位", revoked: "已撤销" },
};
const projections: Record<string, { kind: string; columns: Record<string, string> }> = {
  list_tenants: { kind: "tenant", columns: { name: "租客", contractCount: "合同数" } },
  list_bills: {
    kind: "bill",
    columns: { billNumber: "账单号", currencyCode: "币种", amountMinor: "金额（最小单位）" },
  },
  list_contracts: {
    kind: "contract",
    columns: { contractNumber: "合同号", propertyName: "房产", startDate: "开始", endDate: "结束" },
  },
  list_personal_entries: {
    kind: "entry",
    columns: { occurredOn: "日期", kind: "类型", currencyCode: "币种", amountMinor: "金额（分）" },
  },
  list_bill_cash: cash,
  list_settlement_cash: cash,
};
function displayCell(key: string, value: unknown) {
  if (key === "kind" && typeof value === "string") {
    const labels: Record<string, string> = {
      receipt: "收款",
      refund: "退款",
      income: "收入",
      expense: "支出",
    };
    return labels[value] ?? "—";
  }
  if (typeof value === "boolean") return value ? "是" : "否";
  return typeof value === "string" || typeof value === "number" ? String(value) : "—";
}
