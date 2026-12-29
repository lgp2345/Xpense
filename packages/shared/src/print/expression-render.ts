import type { PrintData, PrintDraft } from "./contracts.js";
import { evaluateText } from "./expression.js";
import { numeric } from "./expression-values.js";
import { fieldsFor } from "./fields.js";
import { required, tableRows } from "./table-columns.js";
import type { PrintComponent } from "./template-guard.js";

/** 汇总读取映射后的原始行，跳过空表占位行和分页表头。 */
export function textRenderer(draft: PrintDraft, data: PrintData, inputs?: Record<string, string>) {
  const fields = new Map(fieldsFor(draft.sceneCode).map((f) => [f.code, f.type]));
  const cache = new Map<string, string[][]>();
  const computed = new Map(
    draft.template.schemas
      .flat()
      .filter((c) => c.type === "text" && c.readOnly && !fields.has(c.name))
      .map((c) => [c.name, String(c.content ?? "")]),
  );
  const results = new Map<string, string>();
  let remainingRows = 100000;
  const scope = {
    field(name: string, raw = false): string | bigint {
      const key = name === "date" ? "printDate" : name === "dateTime" ? "printDateTime" : name;
      const formula = computed.get(key);
      if (formula !== undefined) {
        const value = results.get(key) ?? evaluateText(formula, scope);
        results.set(key, value);
        return value;
      }
      const value = required(data.values, key);
      const type = fields.get(key);
      return !raw && (type === "amount" || type === "number") && value !== "—"
        ? numeric(value)
        : value;
    },
    rows(name: string) {
      const table = draft.fieldBindings.tables[name];
      const source = table && data.tables[table.dataSource];
      if (!table || !source) throw Error("找不到公式引用的表格");
      remainingRows -= source.length;
      if (remainingRows < 0) throw Error("表格公式累计计算不能超过 10 万行");
      const existing = cache.get(name);
      if (existing) return existing;
      // 使用分页前的同一份结果，空表不计占位行。
      const serialized = inputs?.[name];
      const rendered: string[][] =
        serialized && source.length ? JSON.parse(serialized) : tableRows(draft, data, name);
      const rows = rendered.map((row) => row.map((cell) => (cell === "—" ? "" : cell)));
      cache.set(name, rows);
      return rows;
    },
  };
  return (component: PrintComponent, escapeValue?: (value: string) => string) => {
    try {
      return evaluateText(String(component.content ?? ""), scope, escapeValue);
    } catch (error) {
      throw Error(`${component.name}：${error instanceof Error ? error.message : "公式计算失败"}`);
    }
  };
}
