import { valueTypes } from "./component-values.js";
import type { BindingIssue, PrintDraft } from "./contracts.js";
import { type FieldColumn, fieldsFor } from "./fields.js";
import { guardTemplate, type PrintComponent, references, stringArray } from "./template-guard.js";

export function textFields(
  c: PrintComponent,
  catalog: ReadonlyMap<string, unknown>,
  fixed = false,
): string[] {
  if (c.type === "multiVariableText") return stringArray(c.variables) ? c.variables : [];
  if (valueTypes.has(c.type) && !c.readOnly) return !fixed && catalog.has(c.name) ? [c.name] : [];
  if (c.type !== "text" && c.type !== "qrcode" && !valueTypes.has(c.type)) return [];
  if (fixed && !c.readOnly) return [];
  if (!c.readOnly) return [c.name];
  return typeof c.content === "string" ? references(c.content) : [];
}
export function columnChanges(a: string[], b: string[]) {
  const changed = Array.from({ length: Math.max(a.length, b.length) }, (_, i) => i).filter(
    (i) => a[i] !== b[i],
  );
  if (
    a.length === b.length &&
    changed.length === 1 &&
    new Set(a).size === a.length &&
    new Set(b).size === b.length
  )
    return [];
  return changed.map((i) => i + 1);
}
export function resolveFields(d: PrintDraft, issues: BindingIssue[]) {
  const catalog = new Map(fieldsFor(d.sceneCode).map((f) => [f.code, f]));
  const components = d.template.schemas.flat();
  const tables = new Set<string>();
  const resolved = new Map<string, FieldColumn | (Omit<FieldColumn, "type"> & { type: "table" })>();
  const staticComponents = d.template.basePdf.staticSchema ?? [];
  for (const [index, c] of [...components, ...staticComponents].entries()) {
    const fixed = index >= components.length;
    const add = (reason: string, column?: number) =>
      issues.push({ kind: "rebind", component: c.name, reason, column });
    if (c.type === "table") {
      if (fixed) continue;
      tables.add(c.name);
      const t = Object.hasOwn(d.fieldBindings.tables, c.name)
        ? d.fieldBindings.tables[c.name]
        : undefined;
      if (!t) {
        add("表格未绑定");
        continue;
      }
      const source = catalog.get(t.dataSource);
      if (source?.type !== "table") {
        add("表格数据源不适用于当前场景");
        continue;
      }
      resolved.set(JSON.stringify([c.name]), source);
      const head = stringArray(c.head) ? c.head : [];
      if (t.needsConfirmation) add("请重新确认列映射", 1);
      for (const i of columnChanges(t.confirmedHeaders, head)) add("表头顺序或列数改变", i);
      if (t.columns.length !== head.length)
        add("映射列数不匹配", Math.min(head.length, t.columns.length) + 1);
      t.columns.forEach((code, i) => {
        const column = source.columns.find((f) => f.code === code);
        if (column) resolved.set(JSON.stringify([c.name, i]), column);
        else add("列字段不适用于此数据源", i + 1);
      });
      continue;
    }
    const codes = textFields(c, catalog, fixed);
    if (c.type === "multiVariableText" && typeof c.text === "string") {
      const used = new Set(references(c.text));
      if (
        used.size !== codes.length ||
        new Set(codes).size !== codes.length ||
        codes.some((k) => !used.has(k))
      )
        add("多变量声明与占位符不一致");
    }
    for (const code of codes) {
      if (fixed && (code === "currentPage" || code === "totalPages")) continue;
      const field = catalog.get(code);
      if (!field || field.type === "table") add(`当前场景缺少文本字段 ${code}`);
      else if (
        !fixed &&
        c.readOnly &&
        components.some(
          (x) =>
            x.name === code &&
            (x.readOnly || (x.type !== "text" && x.type !== "qrcode" && !valueTypes.has(x.type))),
        )
      )
        add("只读引用与其他组件名称冲突");
      else resolved.set(JSON.stringify([c.name, code]), field);
    }
  }
  for (const name of Object.keys(d.fieldBindings.tables)) {
    if (!tables.has(name))
      issues.push({ kind: "rebind", component: name, reason: "原表格已移除或改名" });
  }
  return resolved;
}
export function inspectDraft(d: PrintDraft): BindingIssue[] {
  const issues = guardTemplate(d);
  if (issues.length) return issues;
  resolveFields(d, issues);
  const footer = new Set<string>();
  const names = new Set(d.template.schemas.flat().map((c) => c.name));
  for (const name of [
    ...d.paginationSettings.totals.names,
    ...d.paginationSettings.signatures.names,
  ]) {
    if (!names.has(name) || footer.has(name))
      issues.push({ kind: "rebind", component: name, reason: "页尾组件丢失或重复" });
    footer.add(name);
  }
  return issues;
}
