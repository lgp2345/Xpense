import type { ColumnBinding, FieldBindings, PrintData, PrintDraft } from "./contracts.js";
import { compileExpression } from "./expression.js";
import { display, numeric, type Value } from "./expression-values.js";
import { fieldsFor } from "./fields.js";
import { sampleFor } from "./samples.js";
import type { SceneCode } from "./scenes.js";

type Binding = FieldBindings["tables"][string];
type Formula = Extract<ColumnBinding, { type: "formula" }>;
type Cell = { text: string; value: Value | null };
const reserved = new Set([
  "Math",
  "Number",
  "String",
  "Boolean",
  "parseInt",
  "parseFloat",
  "true",
  "false",
  "date",
  "dateTime",
  "currentPage",
  "totalPages",
  "constructor",
  "prototype",
  "__proto__",
  "eval",
  "window",
  "Function",
  "globalThis",
  "this",
]);
const message = (error: unknown) => (error instanceof Error ? error.message : "计算失败");
export function required(row: Record<string, string>, key: string) {
  const value = row[key];
  if (!Object.hasOwn(row, key) || typeof value !== "string") throw Error(`缺少打印字段 ${key}`);
  return value || "—";
}
function format(value: Value | null, column: Formula): Cell {
  if (value === null && column.emptyValue === "zero") value = 0n;
  if (value === null) return { text: column.emptyValue === "blank" ? "" : "—", value };
  if (column.precision === null) return { text: display(value), value };
  const text = display(numeric(value), column.precision);
  return { text, value: numeric(text) };
}

class MissingValue extends Error {}
class CellFailure extends Error {}

/** 每个表格只解析一次。列顺序只决定展示位置，依赖按编码查找。 */
export function columnPlan(scene: SceneCode, binding: Binding) {
  const fields = fieldsFor(scene);
  const source = fields.find((f) => f.code === binding.dataSource);
  if (source?.type !== "table") throw Error("表格数据源不适用于当前场景");
  const rowFields = new Map(source.columns.map((f) => [f.code, f]));
  const globals = new Map(fields.filter((f) => f.type !== "table").map((f) => [f.code, f]));
  const names = new Map<string, number>();
  const errors = new Map<number, string>();
  const formulas = new Map<number, ReturnType<typeof compileExpression>>();
  const { columns } = binding;
  columns.forEach((column, index) => {
    if (typeof column === "string") {
      if (!rowFields.has(column)) errors.set(index, "列字段不适用于此数据源");
      return;
    }
    if (column.type === "constant") return;
    const { code } = column;
    if (
      !/^[\p{L}_][\p{L}\p{N}_]{0,63}$/u.test(code) ||
      reserved.has(code) ||
      rowFields.has(code) ||
      fields.some((f) => f.code === code)
    ) {
      errors.set(index, "请使用唯一的计算编码，不能与业务字段或保留字重名");
      return;
    }
    const previous = names.get(code);
    if (previous !== undefined) {
      errors.set(previous, "计算编码重复");
      errors.set(index, "计算编码重复");
      return;
    }
    names.set(code, index);
    try {
      const match = /^\{([^{}]+)\}$/.exec(column.expression.trim());
      if (!match) throw Error("请把完整公式写在一对大括号内");
      const expr = compileExpression(match[1] ?? "");
      if (expr.tables.size) throw Error("逐行公式不能引用整张表，请在只读文本中汇总");
      formulas.set(index, expr);
    } catch (e) {
      errors.set(index, message(e));
    }
  });
  const depths = new Map<number, number>();
  const visiting = new Set<number>();
  function visit(i: number): number {
    if (visiting.has(i)) throw Error("计算列存在循环引用");
    if (visiting.size >= 32) throw Error("计算列依赖超过 32 层");
    const cached = depths.get(i);
    if (cached) return cached;
    visiting.add(i);
    let depth = 1;
    try {
      for (const key of formulas.get(i)?.fields ?? []) {
        const next = names.get(key);
        if (next !== undefined) depth = Math.max(depth, 1 + visit(next));
        else if (!rowFields.has(key) && !globals.has(key)) throw Error(`找不到字段或计算列 ${key}`);
      }
      if (depth > 32) throw Error("计算列依赖超过 32 层");
      depths.set(i, depth);
      return depth;
    } finally {
      visiting.delete(i);
    }
  }
  for (const index of formulas.keys()) {
    try {
      visit(index);
    } catch (e) {
      errors.set(index, message(e));
    }
  }
  function row(
    values: PrintData["values"],
    record: Record<string, string>,
    table: string,
    line: number,
  ) {
    const cache = new Map<number, Cell>();
    function field(key: string): Value {
      const other = names.get(key);
      if (other !== undefined) {
        const { value } = cell(other);
        if (value === null) throw new MissingValue();
        return value;
      }
      const local = rowFields.get(key);
      const definition = local ?? globals.get(key);
      const raw = required(local ? record : values, key);
      if (raw === "—") throw new MissingValue();
      return definition?.type === "amount" || definition?.type === "number" ? numeric(raw) : raw;
    }
    function evaluate(index: number, column: ColumnBinding): Cell {
      if (typeof column === "string") {
        const text = required(record, column);
        return { text, value: text };
      }
      if (column.type === "constant") return { text: column.value, value: column.value };
      const expr = formulas.get(index);
      if (!expr) throw Error("计算公式无效");
      try {
        const value = expr.compute({
          field,
          rows: () => {
            throw Error("不支持嵌套汇总");
          },
        });
        return format(value, column);
      } catch (e) {
        if (e instanceof MissingValue) return format(null, column);
        throw e;
      }
    }
    function cell(index: number): Cell {
      const cached = cache.get(index);
      if (cached) return cached;
      try {
        const issue = errors.get(index);
        if (issue) throw Error(issue);
        const column = columns[index];
        if (column === undefined) throw Error("缺少列映射");
        const result = evaluate(index, column);
        cache.set(index, result);
        return result;
      } catch (e) {
        if (e instanceof CellFailure) throw e;
        throw new CellFailure(`${table} 第 ${line} 行第 ${index + 1} 列：${message(e)}`);
      }
    }
    return (index: number) => cell(index).text;
  }
  return { errors, row, formulas };
}

export function tableRows(draft: PrintDraft, data: PrintData, name: string) {
  const binding = draft.fieldBindings.tables[name];
  if (!binding) throw Error(`缺少表格映射 ${name}`);
  const rows = data.tables[binding.dataSource];
  if (!rows) throw Error(`缺少打印数据源 ${binding.dataSource}`);
  const plan = columnPlan(draft.sceneCode, binding);
  return rows.map((record, i) => {
    const get = plan.row(data.values, record, name, i + 1);
    return binding.columns.map((_, index) => get(index));
  });
}

/** 试算只使用当前场景的虚构样例，其他未配置列不阻塞本列。 */
export function previewColumn(scene: SceneCode, binding: Binding, index: number) {
  const data = sampleFor(scene, "normal");
  const plan = columnPlan(scene, binding);
  const error = plan.errors.get(index);
  if (error) throw Error(error);
  const rows = data.tables[binding.dataSource] ?? [];
  return rows.map((record, i) => ({
    label: record.feeName ?? `第 ${i + 1} 行`,
    value: plan.row(data.values, record, "样例", i + 1)(index),
  }));
}
