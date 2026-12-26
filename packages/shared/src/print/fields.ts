import { type SceneCode, sceneCodes, sceneFor } from "./scenes.js";

export type FieldColumn = {
  code: string;
  name: string;
  type: "text" | "date" | "datetime" | "amount" | "number";
  unit: string;
  description: string;
  example: string;
};
export type FieldDef = (
  | FieldColumn
  | (Omit<FieldColumn, "type"> & { type: "table"; columns: FieldColumn[] })
) & { scenes: SceneCode[] };
function field(
  code: string,
  name: string,
  example: string,
  description: string,
  type: FieldColumn["type"] = "text",
  unit = "",
): FieldColumn {
  return { code, name, example, description, type, unit };
}
function amount(code: string, name: string, example: string, description: string) {
  return field(code, name, example, description, "amount", "账单币种");
}
const start = field("periodStart", "费用起日", "2026-12-01", "费用期间首日", "date");
const end = field("periodEnd", "费用止日", "2026-12-31", "费用期间末日", "date");
const row = field("rowNumber", "序号", "1", "从 1 开始的行号", "number");
const tenant = field("tenantName", "承租人", "张三", "出账时的承租人姓名");
const space = field("spaceName", "空间名称", "301", "出账时的空间名称");
const code = field("spaceCode", "空间编号", "A301", "出账时的空间编号");
const path = field("spacePath", "空间路径", "A 栋 / 301", "出账时的完整空间路径");
const name = field("feeName", "费用名称", "水费", "出账时的收费项目");
const previous = field("previousReading", "上期读数", "100", "计费起始读数", "number", "表计单位");
const current = field("currentReading", "本期读数", "110", "计费截止读数", "number", "表计单位");
const quantity = field("quantity", "数量", "10", "实际用量或完整计费项数", "number", "计费单位");
const price = field("unitPrice", "单价", "5.00", "出账时适用单价", "amount", "账单币种/计费单位");
const value = amount("amount", "金额", "50.00", "原费用行金额，保留调整方向");
const note = field("note", "备注", "—", "该费用行备注");
const simple = [row, name, value, note];
const dated = [row, name, start, end, value, note];
const fixed = [row, name, start, end, quantity, price, value, note];
const metered = [row, name, start, end, previous, current, quantity, price, value, note];
function table(code: string, name: string, columns: FieldColumn[], description: string) {
  return {
    code,
    name,
    columns,
    description,
    type: "table" as const,
    unit: "行",
    example: columns.map((c) => c.example).join(" / "),
  };
}
const common = [
  field("billNumber", "账单编号", "ZD-001", "所选账单编号"),
  field("dueDate", "到期日", "2026-12-31", "账单约定到期日", "date"),
  field("currencyCode", "币种", "CNY", "出账时的币种代码"),
  field("billNote", "账单备注", "请核对明细", "出账时的备注"),
  field("propertyName", "房产名称", "幸福公寓", "出账时的房产名称"),
  field("contractNumber", "合同编号", "HT-001", "出账时的合同编号"),
  field("primaryPayerName", "主付款人", "张三", "快照中标记的主付款人"),
  field("tenantNames", "承租人姓名", "张三", "按快照顺序列出的全部承租人"),
  field("tenantCount", "承租人数", "1", "出账时的承租人总数", "number", "人"),
  field("spaceNames", "空间名称", "301", "按快照顺序列出空间名称"),
  field("spaceCodes", "空间编号", "A301", "按快照顺序列出空间编号"),
  field("spacePaths", "空间路径", "A 栋 / 301", "按快照顺序列出完整路径"),
  field("spaceCount", "空间数量", "1", "出账时的空间总数", "number", "个"),
  table(
    "tenantItems",
    "承租人明细",
    [row, tenant, field("isPrimaryPayer", "是否主付款人", "是", "快照中的主付款人标记")],
    "出账时的全部承租人",
  ),
  table("spaceItems", "空间明细", [row, space, code, path], "出账时的全部租赁空间"),
  field("printedBy", "打印人", "示例员工", "当前登录人的显示名"),
  field("printDate", "打印日期", "2026-12-26", "按组织时区生成的日期", "date"),
  field("printDateTime", "打印时间", "2026-12-26 10:00:00", "按组织时区生成的时间", "datetime"),
  amount("receivableAmount", "应收金额", "2,450.00", "原账单应收总额"),
  field(
    "receivableAmountUpper",
    "应收大写",
    "贰仟肆佰伍拾元整",
    "人民币应收金额大写",
    "text",
    "人民币",
  ),
  amount("receivedAmount", "已收金额", "1,000.00", "累计已收，不抵减退款"),
  field("receivedAmountUpper", "已收大写", "壹仟元整", "人民币已收金额大写", "text", "人民币"),
  amount("refundedAmount", "已退金额", "0.00", "累计已退金额"),
  amount("outstandingAmount", "待收金额", "1,450.00", "当前待收余额，纳入结算后不适用"),
  field(
    "outstandingAmountUpper",
    "待收大写",
    "壹仟肆佰伍拾元整",
    "人民币待收余额大写",
    "text",
    "人民币",
  ),
  amount("refundableAmount", "可退金额", "1,000.00", "当前可退余额，纳入结算后不适用"),
];
function category(key: string, label: string, columns: FieldColumn[], example: string) {
  return [
    table(`${key}Items`, `${label}明细`, columns, `本张账单的${label}行`),
    amount(`${key}Total`, `${label}合计`, example, `本张账单的${label}行金额之和`),
  ];
}
const collection = [
  start,
  end,
  field("billingPeriod", "费用期间", "2026-12-01 至 2026-12-31", "费用起止日拼接文本"),
  ...category("rent", "房租", fixed, "2,000.00"),
  ...category("meter", "水电", metered, "350.00"),
  ...category("water", "水费", metered, "50.00"),
  ...category("electricity", "电费", metered, "300.00"),
  ...category("fixedFee", "固定费用", fixed, "100.00"),
  ...category("extraFee", "临时费用", dated, "0.00"),
  ...category("adjustment", "终止调整", dated, "0.00"),
];
const deposit = category("deposit", "押金", simple, "4,000.00");
export function fieldsFor(scene: SceneCode): FieldDef[] {
  const period = scene === sceneFor("period");
  const feeItems = table("feeItems", "费用明细", period ? metered : simple, "本张账单的全部费用行");
  const fields: FieldDef[] = [
    ...[...common, feeItems].map((f) => ({ ...f, scenes: [...sceneCodes] })),
    ...(period ? collection : deposit).map((f): FieldDef => ({ ...f, scenes: [scene] })),
  ];
  return fields.map((f) =>
    f.type === "table" ? { ...f, columns: f.columns.map((column) => ({ ...column })) } : f,
  );
}
