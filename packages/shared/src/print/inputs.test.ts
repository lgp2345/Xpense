import { expect, it } from "vitest";
import type { PrintDraft } from "./contracts.js";
import { toInputs } from "./inputs.js";
import { sampleFor } from "./samples.js";

const group = { mode: "last" as const, names: [] };
const box = { position: { x: 2, y: 2 }, width: 50, height: 12 };
const columns = [
  "feeName",
  "previousReading",
  "currentReading",
  "quantity",
  "unitPrice",
  "amount",
  "note",
];
const map = {
  columns,
  confirmedHeaders: columns,
  needsConfirmation: false,
  dataSource: "feeItems",
};
const draft: PrintDraft = {
  name: "示例",
  sceneCode: "rental.bill.collection",
  template: {
    basePdf: { width: 241, height: 140, padding: [0, 0, 0, 0] },
    schemas: [
      [
        ...["detailGrid", "copy"].map((name) => ({ ...box, type: "table", name, head: columns })),
        { ...box, type: "table", name: "people", head: ["姓名"] },
        {
          ...box,
          type: "multiVariableText",
          name: "billSummary",
          text: "{primaryPayerName} · {billingPeriod}",
          variables: ["primaryPayerName", "billingPeriod"],
        },
        { ...box, type: "text", name: "extraFeeTotal", content: "设计样例" },
        { ...box, type: "text", name: "label", readOnly: true, content: "租户 {tenantNames}" },
        { ...box, type: "text", name: "fixed", readOnly: true, content: "签字" },
      ],
    ],
  },
  fieldBindings: {
    tables: {
      detailGrid: map,
      copy: map,
      people: {
        ...map,
        dataSource: "tenantItems",
        columns: ["tenantName"],
        confirmedHeaders: ["姓名"],
      },
    },
  },
  paginationSettings: {
    overflow: "auto",
    repeatHead: true,
    showPageNumber: true,
    totals: group,
    signatures: group,
  },
  enabled: true,
  isDefault: false,
  sortOrder: 0,
  remark: null,
};
it("同源多表按列取值，文本变量不递归", () => {
  const data = sampleFor(draft.sceneCode, "normal");
  data.values.tenantNames = "{billNumber}";
  const [input] = toInputs(draft, data);
  expect(JSON.parse(input.detailGrid ?? "")[1]).toEqual([
    "水费",
    "100",
    "110",
    "10",
    "5.00",
    "50.00",
    "—",
  ]);
  expect(input.copy).toBe(input.detailGrid);
  expect(JSON.parse(input.billSummary ?? "").primaryPayerName).toBe("张三");
  expect(input.tenantNames).toBe("{billNumber}");
  expect(input).not.toHaveProperty("fixed");
  expect(input).not.toHaveProperty("billNumber");
});
it("空表和空合计", () => {
  const [input] = toInputs(draft, sampleFor(draft.sceneCode, "empty"));
  expect(JSON.parse(input.detailGrid ?? "")).toEqual([["暂无费用", "", "", "", "", "", ""]]);
  expect(JSON.parse(input.people ?? "")).toEqual([["暂无数据"]]);
  expect(input.extraFeeTotal).toBe("0.00");
});
it("真实数据缺少字段、数据源或单元格时拒绝生成", () => {
  for (const key of ["extraFeeTotal", "feeItems", "amount"]) {
    const data = sampleFor(draft.sceneCode, "normal");
    Reflect.deleteProperty(data.values, key);
    Reflect.deleteProperty(data.tables.feeItems?.[0] ?? {}, key);
    Reflect.deleteProperty(data.tables, key);
    expect(() => toInputs(draft, data)).toThrow();
  }
});
