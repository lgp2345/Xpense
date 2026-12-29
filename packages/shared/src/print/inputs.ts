import { inspectDraft, textFields } from "./bindings.js";
import { valueTypes } from "./component-values.js";
import type { PrintData, PrintDraft } from "./contracts.js";
import { fieldsFor } from "./fields.js";

export function required(row: Record<string, string>, key: string) {
  const value = row[key];
  if (!Object.hasOwn(row, key) || typeof value !== "string") throw new Error(`缺少打印字段 ${key}`);
  return value || "—";
}
/** 只读文本向原生模板提供引用的原始值，不再次解析业务数据。 */
export function toInputs(d: PrintDraft, data: PrintData): [Record<string, string>] {
  const issue = inspectDraft(d)[0];
  if (issue) throw new Error(`${issue.component}：${issue.reason}`);
  const catalog = new Map(fieldsFor(d.sceneCode).map((f) => [f.code, f]));
  const input: Record<string, string> = {};
  for (const c of d.template.schemas.flat()) {
    if (c.type === "table") {
      const t = d.fieldBindings.tables[c.name];
      if (!t) throw new Error(`缺少表格映射 ${c.name}`);
      const rows = data.tables[t.dataSource];
      if (!rows) throw new Error(`缺少打印数据源 ${t.dataSource}`);
      const label = ["spaceItems", "tenantItems"].includes(t.dataSource) ? "暂无数据" : "暂无费用";
      input[c.name] = JSON.stringify(
        rows.length
          ? rows.map((row) => t.columns.map((key) => required(row, key)))
          : [t.columns.map((_, i) => (i ? "" : label))],
      );
    } else if (c.type === "text" && c.readOnly) {
      for (const code of textFields(c, catalog)) {
        if (catalog.has(code)) input[code] = required(data.values, code);
      }
    } else if (
      ["image", "svg", "signature", "list"].includes(c.type) &&
      typeof c.content === "string"
    )
      input[c.name] = c.content;
    else if (valueTypes.has(c.type) && !c.readOnly && !catalog.has(c.name))
      input[c.name] = String(c.content ?? "");
    else {
      const values = Object.fromEntries(
        textFields(c, catalog).map((code) => [code, required(data.values, code)]),
      );
      if (c.type === "multiVariableText") input[c.name] = JSON.stringify(values);
      else Object.assign(input, values);
    }
  }
  return [input];
}
