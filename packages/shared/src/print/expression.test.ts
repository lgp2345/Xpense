import { expect, it } from "vitest";
import { inspectDraft } from "./bindings.js";
import { textRenderer } from "./expression-render.js";
import { sampleFor } from "./samples.js";
import { standardTemplates } from "./standard-templates.js";

function setup() {
  const row = standardTemplates().find((t) => t.draft.sceneCode === "rental.bill.collection");
  if (!row) throw Error("缺少标准收款单");
  const draft = structuredClone(row.draft);
  const data = sampleFor(draft.sceneCode, "normal");
  const component = {
    name: "结果",
    type: "text",
    readOnly: true,
    width: 50,
    height: 10,
    position: { x: 5, y: 5 },
    content: "",
  };
  const render = textRenderer(draft, data);
  return { draft, data, component, calc: (content: string) => render({ ...component, content }) };
}
it("金额定点运算、日期别名、字符串拼接和条件短路", () => {
  const { data, calc } = setup();
  expect(calc("{1+2} {0.1 + 0.2} {(1.005).toFixed(2)}")).toBe("3 0.3 1.01");
  expect(calc("{(receivableAmount - receivedAmount).toFixed(2)}")).toBe("1450.00");
  expect(calc('{receivableAmount > 0 ? "待收" : 1/0}')).toBe("待收");
  expect(calc("{Math.round(-1.5)} {Math.max(1,2)*3} {Math.abs(-2)}")).toBe("-1 6 2");
  expect(calc("{date} {dateTime}")).toBe(`${data.values.printDate} ${data.values.printDateTime}`);
  data.values.billNumber = "001{1+2}";
  expect(calc('{billNumber + " / " + currencyCode}')).toBe("001{1+2} / CNY");
  expect(calc("{refundedAmount}")).toBe("0.00");
  expect(calc("{true} {false} { refundedAmount }")).toBe("true false 0.00");
  expect(() => calc("{1/0}")).toThrow(/结果.*除数/);
  expect(() => calc("{Number(billNumber)}")).toThrow(/有效数字/);
});
it("水电差额按表格组件名称及映射顺序计算，空表不统计占位行", () => {
  const { draft, data, component, calc } = setup();
  const table = draft.template.schemas.flat().find((c) => c.type === "table");
  if (!table) throw Error("缺少表格");
  const binding = draft.fieldBindings.tables[table.name];
  if (!binding) throw Error("缺少绑定");
  delete draft.fieldBindings.tables[table.name];
  table.name = "字段1";
  draft.fieldBindings.tables[table.name] = binding;
  const content = "{字段1.reduce((sum,row)=>sum+Number(row[2] || 0)-Number(row[1] || 0),0)}";
  expect(calc(content)).toBe("210");
  expect(calc("{字段1.reduce((sum,row)=>sum+parseFloat(row[5] || 0),0).toFixed(2)}")).toBe(
    "2450.00",
  );
  draft.template.schemas[0]?.push({
    ...component,
    content: "{字段1.reduce((s,r)=>s+Number(r[99]),0)}",
  });
  expect(inspectDraft(draft).some((i) => i.reason.includes("第 100 列"))).toBe(true);
  data.tables.feeItems = [];
  expect(textRenderer(draft, data)({ ...component, content })).toBe("0");
});

it("只读小计和税额可按组件名引用，不允许循环引用", () => {
  const { draft, component, data } = setup();
  const subtotal = {
    ...component,
    name: "subtotal",
    content: "{receivableAmount - receivedAmount}",
  };
  const tax = { ...component, name: "tax", content: "{Number(subtotal) * 0.1}" };
  const total = {
    ...component,
    name: "total",
    content: "{(Number(subtotal) + Number(tax)).toFixed(2)}",
  };
  draft.template.schemas[0]?.push(total, subtotal, tax);
  expect(inspectDraft(draft)).toEqual([]);
  expect(textRenderer(draft, data)(total)).toBe("1595.00");
  subtotal.content = "{total}";
  expect(inspectDraft(draft).some((i) => i.reason.includes("循环"))).toBe(true);
});
