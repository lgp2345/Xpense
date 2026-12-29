import { fireEvent, render, screen } from "@testing-library/react";
import { fieldsFor, inspectDraft, standardTemplates } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { FieldReference } from "./field-reference";
import { reconcileDraft, TableMappings } from "./table-mappings";
import type { DesignSession } from "./use-design-session";

const draft = standardTemplates()[0]?.draft;
if (!draft) throw Error("缺少样单");
it("分别复制编码和只读占位符", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  render(
    <FieldReference
      session={{ draft } as DesignSession}
      issues={[]}
      fields={fieldsFor(draft.sceneCode).filter((f) => f.code === "primaryPayerName")}
    />,
  );
  for (const name of [/复制编码/, /复制表达式/])
    fireEvent.click(screen.getByRole("button", { name }));
  expect(writeText.mock.calls.flat()).toEqual(["primaryPayerName", "{primaryPayerName}"]);
  await screen.findByText(/已复制/);
});
it("单列改名保留绑定，列重排追踪唯一列，同名列及场景变化不能静默通过", () => {
  const next = structuredClone(draft);
  const table = next.template.schemas.flat().find((c) => c.type === "table");
  if (!table || !Array.isArray(table.head)) throw Error("缺少明细");
  const binding = draft.fieldBindings.tables[table.name];
  table.head[0] = "收费名称";
  const renamed = reconcileDraft(draft, next);
  expect(renamed.fieldBindings.tables[table.name]?.columns).toEqual(binding?.columns);
  expect(inspectDraft(renamed)).toEqual([]);
  const moved = structuredClone(renamed);
  const grid = moved.template.schemas.flat().find((c) => c.type === "table");
  if (!grid || !Array.isArray(grid.head)) throw Error("缺少明细");
  grid.head.reverse();
  expect(reconcileDraft(renamed, moved).fieldBindings.tables[table.name]?.columns).toEqual(
    binding?.columns.slice().reverse(),
  );
  grid.head.fill("同名");
  const ambiguous = reconcileDraft(renamed, moved);
  expect(inspectDraft(ambiguous)).toContainEqual(
    expect.objectContaining({ kind: "rebind", component: table.name }),
  );
  expect(ambiguous.fieldBindings.tables[table.name]?.needsConfirmation).toBe(true);
  const switched = reconcileDraft(renamed, { ...renamed, sceneCode: "rental.bill.deposit" });
  expect(switched.isDefault).toBe(false);
  expect(inspectDraft(switched).length).toBeGreaterThan(0);
});
it("同名表头的原生编辑即使没有可观察差异也须逐列核对，读回本身不重置确认", () => {
  const original = structuredClone(draft);
  const table = original.template.schemas.flat().find((c) => c.type === "table");
  if (!table || !Array.isArray(table.head)) throw Error("缺少表格");
  const binding = original.fieldBindings.tables[table.name];
  if (!binding) throw Error("缺少映射");
  table.head.fill("重复标题");
  binding.confirmedHeaders = table.head.map(String);
  expect(inspectDraft(reconcileDraft(original, original))).toEqual([]);
  const changed = reconcileDraft(original, original, true);
  expect(inspectDraft(changed)).toHaveLength(1);
  let current = changed;
  const panel = () => (
    <TableMappings
      fields={fieldsFor(current.sceneCode)}
      issues={inspectDraft(current)}
      session={
        {
          draft: current,
          change: (next) => {
            current = next;
          },
        } as DesignSession
      }
    />
  );
  const view = render(panel());
  for (let i = 0; i < table.head.length; i++) {
    const button = screen.getAllByRole("button", { name: "确认" })[0];
    if (!button) throw Error("未显示逐列确认");
    fireEvent.click(button);
    view.rerender(panel());
    expect(inspectDraft(current)).toHaveLength(i === table.head.length - 1 ? 0 : 1);
  }
});

it("只读文本示例使用实际的表格组件名和映射列序号", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  render(<FieldReference session={{ draft } as DesignSession} issues={[]} fields={[]} />);
  fireEvent.click(screen.getByRole("button", { name: "只读文本公式示例" }));
  fireEvent.click(await screen.findByRole("button", { name: /复制.*金额合计公式/ }));
  const table = draft.template.schemas.flat().find((c) => c.type === "table");
  if (!table) throw Error("缺少表格");
  const index = draft.fieldBindings.tables[table.name]?.columns.indexOf("amount");
  expect(writeText).toHaveBeenCalledWith(
    `{${table.name}.reduce((sum,row) => sum + Number(row[${index}] || 0), 0).toFixed(2)}`,
  );
  await screen.findByText(/已复制/);
});
