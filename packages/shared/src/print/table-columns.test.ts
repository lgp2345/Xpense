import { expect, it } from "vitest";
import { inspectDraft } from "./bindings.js";
import { printDraftSchema } from "./contracts.js";
import { textRenderer } from "./expression-render.js";
import { toInputs } from "./inputs.js";
import { sampleFor } from "./samples.js";
import { standardTemplates } from "./standard-templates.js";

function formula(code: string, expression: string, precision: number | null = null) {
  return { type: "formula" as const, code, expression, precision, emptyValue: "dash" as const };
}
function setup() {
  const seed = standardTemplates().find((s) => s.draft.sceneCode === "rental.bill.collection");
  if (!seed) throw Error("缺少模板");
  const draft = structuredClone(seed.draft);
  const table = draft.template.schemas.flat().find((c) => c.type === "table");
  if (!table) throw Error("缺少表格");
  const binding = draft.fieldBindings.tables[table.name];
  if (!binding) throw Error("缺少映射");
  binding.dataSource = "meterItems";
  const head = ["费用", "金额", "差值", "单位", "文本", "条件", "场景"];
  table.head = head;
  binding.confirmedHeaders = head;
  binding.columns = [
    "feeName",
    formula("cost", "{difference * unitPrice}", 2),
    formula("difference", "{currentReading - previousReading}"),
    { type: "constant", value: "元" },
    formula("label", "{feeName + '用量'}"),
    formula("positive", "{difference > 0 ? '有' : '无'}"),
    formula("net", "{receivableAmount - receivedAmount}", 2),
  ];
  const data = sampleFor(draft.sceneCode, "normal");
  const rows = () => JSON.parse(toInputs(draft, data)[0][table.name] ?? "");
  return { draft, table, binding, data, rows };
}
it("兼容旧列、常量、隐藏字段、跨列前向引用、场景字段及按实际输出汇总", () => {
  const { draft, data, table, rows } = setup();
  expect(printDraftSchema.parse(draft)).toEqual(draft);
  expect(inspectDraft(draft)).toEqual([]);
  expect(rows()).toEqual([
    ["水费", "50.00", "10", "元", "水费用量", "有", "1450.00"],
    ["电费", "300.00", "200", "元", "电费用量", "有", "1450.00"],
  ]);
  const summary = {
    ...table,
    type: "text",
    content: `{${table.name}.reduce((s,r)=>s+Number(r[1]),0).toFixed(2)}`,
  };
  expect(textRenderer(draft, data)(summary)).toBe("350.00");
  data.tables.meterItems = [];
  expect(rows()[0][0]).toBe("暂无费用");
  expect(textRenderer(draft, data)(summary)).toBe("0.00");
});
it("精确舍入、空值策略、缺失字段和除零定位", () => {
  const { data, binding, rows, table } = setup();
  const water = data.tables.meterItems?.[0];
  if (!water) throw Error("缺少水费");
  Object.assign(water, { currentReading: "100.1", previousReading: "100", unitPrice: "10.05" });
  expect(rows()[0][1]).toBe("1.01");
  water.currentReading = "—";
  for (const [emptyValue, expected] of [
    ["dash", "—"],
    ["blank", ""],
    ["zero", "0"],
  ] as const) {
    binding.columns[2] = {
      ...formula("difference", "{currentReading - previousReading}"),
      emptyValue,
    };
    expect(rows()[0][2]).toBe(expected);
  }
  binding.columns[2] = formula("difference", "{previousReading / 0}");
  expect(rows).toThrow(new RegExp(`${table.name}.*第 1 行.*第 3 列.*除数`));
  delete water.previousReading;
  expect(rows).toThrow(/缺少打印字段/);
});
it("拒绝循环依赖、字段冲突、跨场景字段、嵌套汇总、脚本和无效精度", () => {
  const { draft, binding } = setup();
  for (const item of [
    formula("difference", "{cost}"),
    formula("cost", "{1}"),
    formula("feeName", "{1}"),
    formula("difference", "{depositTotal}"),
    formula("difference", "{xxx.length}"),
    formula("difference", "{Math.constructor(1)}"),
    formula("difference", "{currentReading} - {previousReading}"),
    formula("difference", "{__proto__}"),
  ]) {
    binding.columns[2] = item;
    expect(inspectDraft(draft).length, item.expression).toBeGreaterThan(0);
  }
  binding.columns[2] = formula("difference", "{1}", 13);
  expect(printDraftSchema.safeParse(draft).success).toBe(false);
});
