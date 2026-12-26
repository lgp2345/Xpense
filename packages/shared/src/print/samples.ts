import type { PrintData } from "./contracts.js";
import { fieldsFor } from "./fields.js";
import { type SceneCode, sceneFor } from "./scenes.js";

export type SampleKind = "normal" | "long" | "multi" | "empty" | "zero";
type Row = Record<string, string>;
const charges: Row[] = [
  { feeName: "房租", amount: "2,000.00", quantity: "1", unitPrice: "2,000.00" },
  {
    feeName: "水费",
    amount: "50.00",
    previousReading: "100",
    currentReading: "110",
    quantity: "10",
    unitPrice: "5.00",
  },
  {
    feeName: "电费",
    amount: "300.00",
    previousReading: "200",
    currentReading: "400",
    quantity: "200",
    unitPrice: "1.50",
  },
  { feeName: "物业费", amount: "100.00", quantity: "1", unitPrice: "100.00" },
];
function fees(period: boolean, kind: SampleKind): Record<string, Row[]> {
  if (kind === "empty") return {};
  if (kind === "multi" || kind === "zero") {
    const label = period ? "临时费用" : "租赁押金";
    const rows = Array.from({ length: kind === "multi" ? 60 : 1 }, (_, i) => ({
      feeName: label + String(i + 1),
      amount: kind === "multi" ? "1.00" : "0.00",
    }));
    return { feeItems: rows, [period ? "extraFeeItems" : "depositItems"]: rows };
  }
  if (!period) {
    const rows = [{ feeName: "租赁押金", amount: "4,000.00" }];
    return { feeItems: rows, depositItems: rows };
  }
  return {
    feeItems: charges,
    rentItems: charges.slice(0, 1),
    meterItems: charges.slice(1, 3),
    waterItems: charges.slice(1, 2),
    electricityItems: charges.slice(2, 3),
    fixedFeeItems: charges.slice(3),
  };
}

/** 设计器使用固定的虚构数据，每次调用生成独立对象。 */
export function sampleFor(scene: SceneCode, kind: SampleKind): PrintData {
  const period = scene === sceneFor("period");
  const values: PrintData["values"] = {};
  const tables: PrintData["tables"] = {};
  const rows = fees(period, kind);
  const special = kind === "multi" || kind === "zero" || kind === "empty";
  const longText = "示例公寓北区一号楼配套服务费及公共区域维护费".repeat(4);
  for (const field of fieldsFor(scene)) {
    if (field.type !== "table") {
      let example = field.example;
      if (special && field.type === "amount") example = "0.00";
      if (special && field.unit === "人民币") example = "零元整";
      values[field.code] = example;
      continue;
    }
    const subject = field.code === "tenantItems" || field.code === "spaceItems";
    const source: Row[] = subject && kind !== "empty" ? [{}] : (rows[field.code] ?? []);
    tables[field.code] = source.map((row, index) => {
      const cells: Row = {
        rowNumber: String(index + 1),
        periodStart: "2026-12-01",
        periodEnd: "2026-12-31",
        ...row,
      };
      if (kind === "long" && !subject) cells.note = longText;
      return Object.fromEntries(
        field.columns.map((c) => [c.code, cells[c.code] ?? (subject ? c.example : "—")]),
      );
    });
  }
  if (!period) {
    values.billNumber = "YJ-001";
    if (!special)
      Object.assign(values, {
        receivableAmount: "4,000.00",
        receivableAmountUpper: "肆仟元整",
        outstandingAmount: "3,000.00",
        outstandingAmountUpper: "叁仟元整",
      });
  }
  if (kind === "empty") {
    for (const key of [
      "tenantNames",
      "primaryPayerName",
      "spaceNames",
      "spaceCodes",
      "spacePaths",
      "billNote",
    ])
      values[key] = "—";
    values.tenantCount = "0";
    values.spaceCount = "0";
  }
  if (kind === "long") values.billNote = longText;
  if (kind === "multi") {
    values[period ? "extraFeeTotal" : "depositTotal"] = "60.00";
    values.receivableAmount = values.outstandingAmount = "60.00";
    values.receivableAmountUpper = values.outstandingAmountUpper = "陆拾元整";
  }
  return { values, tables };
}
