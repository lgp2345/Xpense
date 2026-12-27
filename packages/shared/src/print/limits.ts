import { fixedRows, listItems } from "./component-values.js";
import type { PrintData, PrintDraft } from "./contracts.js";
import { guardTemplate } from "./template-guard.js";
export type RenderInput = { draft: PrintDraft; data: PrintData };
export function printLimit(message: string) {
  return Object.assign(new Error(message), { code: "PRINT_LIMIT" });
}
export function assertPageLimit(count: number) {
  if (count > 30) throw printLimit("打印页数不能超过 30 页");
}
export function assertTemplateLimits(draft: PrintDraft) {
  assertPageLimit(draft.template.schemas.length);
  if (new TextEncoder().encode(JSON.stringify(draft)).length > 1048576)
    throw printLimit("打印模板不能超过 1 MiB");
}
export function assertPrintLimits({ draft, data }: RenderInput) {
  assertTemplateLimits(draft);
  const problem = guardTemplate(draft)[0];
  if (problem) throw printLimit(problem.reason);
  let rows = 0;
  const fixed = draft.template.basePdf.staticSchema ?? [];
  for (const c of [...draft.template.schemas.flat(), ...fixed]) {
    if (c.type === "list") rows += listItems(String(c.content ?? "")).length;
    if (c.type === "table") {
      if (fixed.includes(c) && Array.isArray(c.head))
        rows += fixedRows(String(c.content), c.head.length).length;
      else {
        const source = draft.fieldBindings.tables[c.name]?.dataSource;
        if (source) rows += Math.max(1, data.tables[source]?.length ?? 0);
      }
    }
    if (rows > 1000) throw printLimit("累计明细不能超过 1000 行");
  }
}
