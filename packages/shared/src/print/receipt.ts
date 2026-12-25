import { formatMinorMoney } from "../currencies.js";

/** 字段键用于模板绑定，显示名称可修改。缺值默认保留标签。 */
export const receiptFields = {
  propertyName: { label: "房产名称", type: "text", group: "门店" },
  receiptNumber: { label: "收款流水号", type: "text", group: "收款" },
  occurredOn: { label: "收款日期", type: "date", group: "收款" },
  room: { label: "租赁单位", type: "text", group: "收款" },
  dueMinor: { label: "本期应收合计", type: "money", group: "收款" },
  paidMinor: { label: "本次实收总额", type: "money", group: "收款" },
  creator: { label: "模板创建人", type: "text", group: "模板信息" },
} as const;
export const receiptColumns = {
  label: { label: "费用名称", type: "text" },
  periodStart: { label: "收费开始日期", type: "date" },
  periodEnd: { label: "收费结束日期", type: "date" },
  amountMinor: { label: "应收金额", type: "money" },
} as const;
export type ReceiptField = keyof typeof receiptFields;
export type ReceiptColumn = keyof typeof receiptColumns;
export type ReceiptLine = {
  label: string;
  periodStart: string | null;
  periodEnd: string | null;
  amountMinor: number;
};
export type ReceiptData = {
  receiptNumber: string;
  propertyName: string;
  occurredOn: string;
  room: string | null;
  currencyCode: string;
  dueMinor: number;
  paidMinor: number;
  creator: string | null;
  lines: ReceiptLine[];
};
export type ReceiptBinding = {
  key: ReceiptField;
  label: string;
  prefix?: string;
  suffix?: string;
  hideIfMissing?: boolean;
};

/** 展示层按稳定键取值，标签、前后缀和隐藏策略仅影响输出。 */
export function formatReceiptField<K extends ReceiptField>(
  data: Pick<ReceiptData, K | "currencyCode">,
  binding: ReceiptBinding & { key: K },
): string {
  const value = data[binding.key];
  const label = binding.label ? `${binding.label}：` : "";
  if (value === null) return binding.hideIfMissing ? "" : label;
  const text = typeof value === "number" ? formatMinorMoney(value, data.currencyCode) : value;
  return label + (binding.prefix ?? "") + text + (binding.suffix ?? "");
}
