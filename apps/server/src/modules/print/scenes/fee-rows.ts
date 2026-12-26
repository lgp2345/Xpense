import {
  fieldsFor,
  type PrintData,
  type RentalBillDetail,
  type RentalBillLine,
  type RentalBillLineKind,
  sceneFor,
} from "@xpense/shared";
import { parseDecimal4 } from "../../rental/rental-decimal.rules.js";
import { amountText, empty } from "./amounts.js";

const sources: Record<RentalBillLineKind, string[]> = {
  rent_period: ["rent"],
  deposit: ["deposit"],
  termination_adjustment: ["adjustment"],
  water: ["water", "meter"],
  electricity: ["electricity", "meter"],
  fixed_fee: ["fixedFee"],
  extra_fee: ["extraFee"],
};

function decimal(scaled: bigint, minimum = 0) {
  const text = scaled.toString().padStart(5, "0");
  const fraction = text.slice(-4).replace(/0+$/, "").padEnd(minimum, "0");
  return text.slice(0, -4) + (fraction ? `.${fraction}` : "");
}

function pricing(line: RentalBillLine): Record<string, string> {
  const fee = line.feeSnapshot;
  if (fee?.kind === "water" || fee?.kind === "electricity") {
    const previous = parseDecimal4(fee.startReading);
    const current = parseDecimal4(fee.endReading);
    if (current < previous) throw new RangeError("本次读数不能小于前次读数");
    return {
      previousReading: decimal(previous),
      currentReading: decimal(current),
      quantity: decimal(current - previous),
      unitPrice: decimal(parseDecimal4(fee.unitPrice), 2),
    };
  }
  if (fee?.kind === "fixed_fee" && fee.calculationMode === "full_period")
    return { quantity: "1", unitPrice: amountText(fee.periodAmountMinor) };
  if (
    line.kind === "rent_period" &&
    line.coveredDays &&
    line.coveredDays === line.referenceDays &&
    line.baseRentAmountMinor != null
  ) {
    return { quantity: "1", unitPrice: amountText(line.baseRentAmountMinor) };
  }
  return {};
}

/** 同一费用行只在各自视图内累计一次，不使用调整元数据或重算单价。 */
export function feeData(bill: RentalBillDetail): PrintData {
  const tables: PrintData["tables"] = {};
  const values: PrintData["values"] = {};
  const grouped = new Map<string, RentalBillLine[]>();
  const sorted = [...bill.lines].sort((a, b) => a.sortOrder - b.sortOrder);
  grouped.set("feeItems", sorted);
  for (const line of sorted) {
    for (const group of sources[line.kind]) {
      const key = `${group}Items`;
      const rows = grouped.get(key) ?? [];
      rows.push(line);
      grouped.set(key, rows);
    }
  }
  for (const field of fieldsFor(sceneFor(bill.type))) {
    if (field.type !== "table" || field.code === "tenantItems" || field.code === "spaceItems")
      continue;
    const lines = grouped.get(field.code) ?? [];
    if (field.code !== "feeItems")
      values[field.code.replace(/Items$/, "Total")] = amountText(
        lines.reduce((sum, line) => sum + BigInt(line.amountMinor), 0n),
      );
    tables[field.code] = lines.map((line, index) => {
      const row: Record<string, string | null> = {
        rowNumber: String(index + 1),
        feeName: line.label,
        periodStart: line.periodStart,
        periodEnd: line.periodEnd,
        amount: amountText(line.amountMinor),
        note: line.note?.trim() || empty,
        ...pricing(line),
      };
      return Object.fromEntries(field.columns.map(({ code }) => [code, row[code] || empty]));
    });
  }
  return { tables, values };
}

export function feeRows(bill: RentalBillDetail): PrintData["tables"] {
  return feeData(bill).tables;
}
