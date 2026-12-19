import { type ChatAssetAction, type ChatBusinessAction, formatMinorMoney } from "@xpense/shared";
export const assetNames: Record<ChatAssetAction | ChatBusinessAction, string> = {
  "cash.receipt": "登记单笔收款",
  "cash.deposit": "整额确认押金收款",
  "cash.refund": "确认全部待退金额",
  "cash.revokeReceipt": "撤销收款记录",
  "cash.revokeRefund": "撤销退款记录",
  "bill.period": "生成周期账单（不收款）",
  "bill.deposit": "生成押金账单（不收款）",
  "bill.void": "作废账单（不自动重开）",
  "contract.draft": "创建合同草稿（不签约）",
  "contract.confirm": "确认签约",
  "contract.cancel": "取消合同",
  "contract.update": "编辑合同草稿",
  "contract.delete": "删除合同草稿",
  "contract.renew": "创建续租草稿",
  "contract.terminate": "终止合同（不结算）",
  "contract.revoke": "撤销预约终止",
  "contract.parties": "变更承租方",
  "settlement.confirm": "确认结算（不收退款）",
  "property.create": "新增房产",
  "property.copy": "复制房产空间结构",
  "property.delete": "删除房产",
  "property.status": "变更房产状态",
  "property.update": "修改房产",
  "space.create": "新增空间",
  "space.batch": "批量新增空间",
  "space.delete": "删除空间",
  "space.status": "变更空间状态",
  "space.update": "修改空间",
  "space.move": "移动空间",
  "space.rooms": "生成楼层及房号",
  "space.renumber": "批量改号",
  "tenant.create": "新增租客",
  "tenant.delete": "删除租客",
  "tenant.status": "变更租客状态",
  "tenant.update": "修改租客",
};
const labels: Record<string, string> = {
  id: "标识",
  occurredOn: "发生日期",
  entryId: "流水标识",
  target: "资金目标",
  kind: "目标类型",
  settlementId: "结算标识",
  amountMinor: "金额（最小货币单位）",
  currencyCode: "币种",
  dueDate: "到期日",
  period: "账期",
  periodStart: "账期开始",
  periodEnd: "账期结束",
  lines: "费用明细",
  billNumber: "账单号",
  billId: "账单标识",
  readings: "本期读数",
  baselineReadings: "期初读数",
  createTotals: "本次新增合计",
  createCount: "新增数量",
  contractId: "合同标识",
  contractNumber: "合同编号",
  status: "当前状态",
  startDate: "开始时间",
  endDate: "结束时间",
  terminationDate: "终止日期",
  rentAmountMinor: "租金（分）",
  reason: "原因",
  parties: "承租方",
  spaces: "空间",
  version: "版本",
  updatedAt: "更新时间",
  effectiveEndDate: "实际结束日",
  differenceMinor: "结算差额（分）",
  receivedMinor: "已收（分）",
  refundedMinor: "已退（分）",
  finalCostMinor: "最终费用（分）",
  extraFees: "附加费用",
  finalReadings: "终读数",
  propertyId: "房产标识",
  sourceId: "来源房产",
  name: "名称",
  code: "编号",
  type: "类型",
  parentId: "上级空间",
  isActive: "启用",
  isRentable: "可出租",
  sortOrder: "排序",
  note: "备注",
  countryCode: "国家",
  addressLine: "详细地址",
  city: "城市",
  province: "省份",
  district: "区县",
  phone: "电话",
  email: "邮箱",
  primaryContactName: "联系人",
  primaryContactPhone: "联系电话",
  customTypeName: "自定义类型",
  firstFloor: "起始楼层",
  floors: "楼层数",
  rooms: "每层房间数",
  current: "当前对象",
  items: "变更明细",
  source: "来源",
  property: "新房产",
  nodes: "新增空间",
  context: "核对信息",
};
function describe(input: unknown): string {
  if (input === null) return "无";
  if (typeof input === "boolean") return input ? "是" : "否";
  if (typeof input === "object")
    return Object.entries(input)
      .map(([k, v]) => `${labels[k] ?? k} ${describe(v)}`)
      .join(" · ");
  return String(input);
}
export function AssetPreview({ values }: { values: Record<string, unknown> }) {
  const { context, ...fields } = values;
  const money =
    context &&
    typeof context === "object" &&
    "amountMinor" in context &&
    typeof context.amountMinor === "number" &&
    "currencyCode" in context &&
    typeof context.currencyCode === "string"
      ? formatMinorMoney(context.amountMinor, context.currencyCode)
      : undefined;
  return (
    <div className="max-h-72 space-y-1 overflow-auto break-all">
      {money && <p className="font-semibold">金额 {money}</p>}
      {Object.entries({
        ...(context && typeof context === "object" ? context : {}),
        ...fields,
      }).map(([key, value]) => (
        <div key={key}>
          <span className="text-muted-foreground">{labels[key] ?? key} </span>
          {Array.isArray(value) ? (
            <ol className="list-inside list-decimal">
              {value.map((row, i) => (
                <li key={String(row.id ?? row.name ?? i)}>{describe(row)}</li>
              ))}
            </ol>
          ) : (
            describe(value)
          )}
        </div>
      ))}
    </div>
  );
}
