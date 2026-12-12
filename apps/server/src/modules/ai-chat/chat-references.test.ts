import { expect, it } from "vitest";
import { resolveRange } from "./chat-query-range.js";
import { captureRows, projectRentalSnapshot, referenceAt } from "./chat-references.js";

it.each([
  ["2026-12-13", "2026-12-07"],
  ["2024-03-06", "2024-02-29"],
  ["2026-01-02", "2025-12-27"],
])("最近七天包含当地今天 %s", (today, startDate) => {
  expect(resolveRange({ kind: "recent", days: 7 }, today)).toEqual({ startDate, endDate: today });
});
it("拒绝无效天数和反向日期", () => {
  expect(() => resolveRange({ kind: "recent", days: 0 }, "2026-01-01")).toThrow();
  expect(() =>
    resolveRange(
      { kind: "explicit", startDate: "2026-03-02", endDate: "2026-03-01" },
      "2026-01-01",
    ),
  ).toThrow();
});
it("分币种统计全量，限制展示行数，序号不随实时排序变化", () => {
  const rows = Array.from({ length: 2000 }, (_, i) => ({
    ref: { kind: "expense", id: String(i) },
    cells: [String(i)],
    amount: { currency: i % 2 ? "USD" : "CNY", minor: 2 },
  }));
  const result = captureRows(rows);
  rows.reverse();
  expect(result.totals).toEqual({ CNY: "2000", USD: "2000" });
  expect(result.rows).toHaveLength(500);
  expect(result.truncated).toBe(true);
  expect(referenceAt(result.rows, 2).id).toBe("1");
  for (const i of [0, 501, 1.5]) expect(() => referenceAt(result.rows, i)).toThrow();
});

it("空间快照只保存白名单投影，不保留联系人和任意输入", () => {
  const data = projectRentalSnapshot(
    "list_available_spaces",
    { type: "room", phone: "隐藏" },
    {
      items: [
        { id: "s", propertyId: "p", propertyName: "甲", path: [{ name: "301" }], phone: "隐藏" },
      ],
      total: 1,
      page: 1,
      pageSize: 10,
    },
  );
  expect(data?.rows[0]).toEqual({
    ref: { kind: "space", id: "s", propertyId: "p" },
    cells: ["甲 / 301"],
  });
  expect(JSON.stringify(data)).not.toContain("隐藏");
});
it("租客卡片不包含证件和联系方式", () => {
  const data = projectRentalSnapshot(
    "list_tenants",
    {},
    {
      items: [{ id: "a", name: "同名", contractCount: 2, phone: "隐藏", documentNumber: "隐藏" }],
      total: 1,
      page: 1,
      pageSize: 20,
    },
  );
  expect(data?.rows[0]?.cells).toEqual(["同名", "2"]);
  expect(JSON.stringify(data)).not.toContain("隐藏");
});
