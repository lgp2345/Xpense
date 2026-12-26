import { columnChanges, inspectDraft, resolveFields } from "./bindings.js";
import type { BindingIssue, PrintDraft } from "./contracts.js";
import { stringArray } from "./template-guard.js";

/** 比对编辑前后的原生组件，不通过中文标题推断新字段。 */
export function diffBindings(before: PrintDraft, after: PrintDraft): BindingIssue[] {
  const issues = inspectDraft(after);
  if (issues.some((i) => i.kind === "fatal")) return issues;
  const old = new Map(before.template.schemas.flat().map((c) => [c.name, c]));
  const previous = resolveFields(before, []);
  const current = resolveFields(after, []);
  for (const c of after.template.schemas.flat()) {
    const a = old.get(c.name);
    const add = (reason: string, column?: number) => {
      if (!issues.some((i) => i.component === c.name && i.column === column))
        issues.push({ kind: "rebind", component: c.name, column, reason });
    };
    if (c.type === "table" && stringArray(c.head)) {
      if (a?.type !== "table" || !stringArray(a.head)) {
        add("新表格或原名称已变更", 1);
        continue;
      }
      for (const i of columnChanges(a.head, c.head)) add("请核对变更后的列", i);
      const duplicate = c.head.findIndex((title, i, arr) => arr.indexOf(title) !== i);
      if (
        duplicate >= 0 &&
        (JSON.stringify(a) !== JSON.stringify(c) ||
          before.sceneCode !== after.sceneCode ||
          after.fieldBindings.tables[c.name]?.needsConfirmation)
      )
        add("同名表头无法自动追踪", duplicate + 1);
    }
  }
  if (before.sceneCode !== after.sceneCode) {
    for (const [key, next] of current) {
      const prev = previous.get(key);
      if (
        !prev ||
        (prev.code === next.code &&
          prev.type === next.type &&
          prev.description === next.description &&
          prev.unit === next.unit)
      )
        continue;
      const [component, index] = JSON.parse(key);
      issues.push({
        kind: "rebind",
        component,
        column: typeof index === "number" ? index + 1 : undefined,
        reason: "字段编码、类型、单位或含义发生变化",
      });
    }
  }
  return issues;
}
