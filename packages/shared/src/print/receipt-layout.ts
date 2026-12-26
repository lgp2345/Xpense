import type { PrintDraft, PrintTemplate } from "./contracts.js";
import type { PrintComponent } from "./template-guard.js";

const total = "应收合计  ¥{receivableAmount}";
const uppercase = "人民币大写  {receivableAmountUpper}";
const amountHeader = "金额（元）";
const feeGrid = "standardFeeItems";
const depositGrid = "standardDepositItems";

function text(
  name: string,
  content: string,
  x: number,
  y: number,
  width: number,
  fontSize = 10,
): PrintComponent {
  return {
    name,
    content,
    type: "text",
    readOnly: true,
    position: { x, y },
    width,
    height: fontSize > 14 ? 11 : 8,
    fontSize,
    alignment: "left",
    verticalAlignment: "middle",
    lineHeight: 1,
    fontColor: "#111111",
  };
}
function sides(n: number) {
  return { top: n, right: n, bottom: n, left: n };
}
export function receiptLayout(deposit: boolean) {
  const head = deposit
    ? ["序号", "押金项目", amountHeader, "备注"]
    : ["收费项目", "上期读数", "本期读数", "数量", "单价", amountHeader, "备注"];
  const columns = deposit
    ? ["rowNumber", "feeName", "amount", "note"]
    : ["feeName", "previousReading", "currentReading", "quantity", "unitPrice", "amount", "note"];
  const styles = {
    alignment: "center",
    verticalAlignment: "middle",
    fontSize: 10,
    lineHeight: 1.15,
    characterSpacing: 0,
    fontColor: "#111111",
    borderColor: "#555555",
    borderWidth: sides(0.2),
    padding: sides(1.6),
  };
  const grid = {
    name: deposit ? depositGrid : feeGrid,
    type: "table",
    position: { x: 5, y: 30 },
    width: 231,
    height: 18,
    head,
    headWidthPercentages: deposit ? [10, 36, 21, 33] : [17, 12, 12, 10, 12, 15, 22],
    showHead: true,
    repeatHead: true,
    content: JSON.stringify([head.map(() => "")]),
    tableStyles: { borderColor: "#333333", borderWidth: 0.3 },
    headStyles: { ...styles, backgroundColor: "#eeeeee" },
    bodyStyles: { ...styles, backgroundColor: "", alternateBackgroundColor: "" },
    columnStyles: {},
  };
  const body = [
    text("单据标题", `{propertyName} · ${deposit ? "押金" : "账单"}收款单`, 5, 5, 111, 16),
    text("单号", "账单编号  {billNumber}", 118, 7, 68),
    text("日期", "打印日期  {printDate}", 187, 7, 49),
    text("付款方", "主付款人  {primaryPayerName}", 5, 19, 45),
    text("房间", "租赁空间  {spacePaths}", 51, 19, deposit ? 101 : 64),
    ...(deposit
      ? [text("合同", "合同编号  {contractNumber}", 154, 19, 82)]
      : [
          text("账期", "费用期间  {periodStart} 至 {periodEnd}", 116, 19, 76),
          text("到期", "到期日  {dueDate}", 193, 19, 43),
        ]),
    grid,
  ];
  const totals = [
    text("标准应收", total, 5, 103, 78, 13),
    text("标准大写", uppercase, 85, 103, 151, 12),
  ];
  const signatures = ["经办人", "收款人", "交款人"].map((name, i) =>
    text(name, `${name}  ______________`, 5 + i * 79, 117, 73, 11),
  );
  const template: PrintTemplate = {
    basePdf: { width: 241, height: 140, padding: [5, 5, 5, 5] },
    schemas: [[...body, ...totals, ...signatures]],
  };
  return {
    template,
    fieldBindings: {
      tables: {
        [grid.name]: {
          dataSource: deposit ? "depositItems" : "feeItems",
          columns,
          confirmedHeaders: [...head],
          needsConfirmation: false,
        },
      },
    },
    paginationSettings: {
      overflow: "auto",
      showPageNumber: true,
      repeatHead: true,
      totals: { mode: "last", names: totals.map((c) => c.name) },
      signatures: { mode: "last", names: signatures.map((c) => c.name) },
    },
  } satisfies Pick<PrintDraft, "template" | "fieldBindings" | "paginationSettings">;
}

/** 只修改原生渲染副本中的标准标签，保留自定义文案和绑定快照。 */
export function localizeReceipt(
  components: PrintComponent[],
  bindings: PrintDraft["fieldBindings"],
  currency: string | undefined,
) {
  if (!currency || currency === "CNY") return;
  if (/[{}]/.test(currency)) throw new Error("打印币种代码无效");
  const unit = currency === "USD" ? "美元" : currency;
  for (const c of components) {
    if (
      c.type === "table" &&
      (c.name === feeGrid || c.name === depositGrid) &&
      Array.isArray(c.head)
    ) {
      const mapping = bindings.tables[c.name];
      c.head = c.head.map((label, i) =>
        label === amountHeader && mapping?.columns[i] === "amount" ? `金额（${unit}）` : label,
      );
    }
    if (c.name === "标准应收" && c.content === total)
      c.content = `应收合计  ${currency} {receivableAmount}`;
    if (c.name === "标准大写" && c.content === uppercase) c.content = "—";
  }
}
