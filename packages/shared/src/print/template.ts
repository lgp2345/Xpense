import { z } from "zod";
import { type ReceiptData, receiptColumns, receiptFields } from "./receipt.js";

const text = z.string().trim().max(80);
const keys = Object.keys(receiptFields) as [
  keyof typeof receiptFields,
  ...(keyof typeof receiptFields)[],
];
const columns = Object.keys(receiptColumns) as [
  keyof typeof receiptColumns,
  ...(keyof typeof receiptColumns)[],
];
/** 横向位置和宽度使用百分比，纵向按行号自动避让换行内容。 */
export const layoutSchema = z
  .strictObject({
    width: z.number().min(58).max(420),
    height: z.number().min(80).max(600).nullable(),
    margin: z.number().min(2).max(15),
    fontSize: z.number().min(8).max(16),
    columns: z
      .array(z.enum(columns))
      .min(1)
      .max(4)
      .refine((a) => new Set(a).size === a.length),
    fields: z
      .array(
        z.strictObject({
          key: z.enum([...keys, "fixed"]),
          label: text,
          prefix: text,
          suffix: text,
          hideIfMissing: z.boolean(),
          row: z.number().int().min(0).max(50),
          x: z.number().min(0).max(80),
          width: z.number().min(20).max(100),
          size: z.number().min(8).max(24),
        }),
      )
      .min(2)
      .max(40),
  })
  .superRefine((l, ctx) => {
    for (const key of ["receiptNumber", "paidMinor"])
      if (!l.fields.some((f) => f.key === key && !f.hideIfMissing))
        ctx.addIssue({ code: "custom", message: "收款流水号和本次实收总额必须显示" });
    for (const [i, f] of l.fields.entries())
      if (
        f.x + f.width > 100 ||
        l.fields
          .slice(0, i)
          .some((g) => g.row === f.row && g.x < f.x + f.width && f.x < g.x + g.width)
      )
        ctx.addIssue({ code: "custom", message: "字段超出纸张或与同一行的字段重叠" });
  });
export type PrintLayout = z.output<typeof layoutSchema>;
export const basicLayout: PrintLayout = {
  width: 241,
  height: 140,
  margin: 6,
  fontSize: 10,
  columns: ["label", "periodStart", "periodEnd", "amountMinor"],
  fields: (
    [
      "propertyName",
      "fixed",
      "receiptNumber",
      "occurredOn",
      "room",
      "dueMinor",
      "paidMinor",
      "fixed",
    ] as const
  ).map((key, row) => ({
    key,
    row: row >= 5 ? row + 30 : row,
    x: 0,
    width: 100,
    size: row === 1 ? 16 : 10,
    prefix: "",
    suffix: "",
    hideIfMissing: false,
    label:
      key === "fixed"
        ? row === 1
          ? "收款单"
          : "签收人：________________"
        : row === 0
          ? ""
          : receiptFields[key].label,
  })),
};
export type PrintTemplate = {
  id: string;
  name: string;
  propertyId: string | null;
  creator: string;
  enabled: boolean;
  isDefault: boolean;
  published: number;
  revision: number;
  draft: PrintLayout;
  updatedBy: string;
  updatedAt: string;
  hidden: boolean;
  builtIn: boolean;
};
export type PrintDocument = {
  data: ReceiptData;
  layout: PrintLayout;
  version: 1;
  templateId: string;
  published: number;
};
export type PrintChoice = { id: string; name: string; isDefault: boolean };
