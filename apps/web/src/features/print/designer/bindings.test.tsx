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

it("映射面板可插入字段试算并复制计算列汇总，重排列时保留公式", async () => {
  const { default: userEvent } = await import("@testing-library/user-event");
  const user = userEvent.setup();
  const seed = standardTemplates().find((s) => s.draft.sceneCode === "rental.bill.collection");
  if (!seed) throw Error("缺少模板");
  let current = structuredClone(seed.draft);
  const table = current.template.schemas.flat().find((c) => c.type === "table");
  if (!table || !Array.isArray(table.head)) throw Error("缺少表格");
  const binding = current.fieldBindings.tables[table.name];
  if (!binding) throw Error("缺少映射");
  binding.dataSource = "meterItems";
  table.head = ["费用", "差值"];
  binding.confirmedHeaders = ["费用", "差值"];
  binding.columns = ["feeName", "quantity"];
  const props = () => ({
    fields: fieldsFor(current.sceneCode),
    issues: inspectDraft(current),
    session: {
      draft: current,
      change: (d: typeof current) => {
        current = d;
      },
    } as DesignSession,
  });
  const panel = () => <TableMappings {...props()} />;
  const view = render(panel());
  async function select(label: string, value: RegExp) {
    await user.click(screen.getByRole("combobox", { name: `第2列 · 差值${label}` }));
    await user.click(await screen.findByRole("option", { name: value }));
    view.rerender(panel());
  }
  await select("取值方式", /自定义公式/);
  const help = screen.getByRole("button", { name: "第2列 · 差值计算编码说明" });
  await user.hover(help);
  expect(await screen.findByRole("tooltip")).toHaveTextContent("{difference * unitPrice}");
  await user.unhover(help);
  const edit = (label: string, value: string) => {
    fireEvent.change(screen.getByLabelText(`第2列 · 差值${label}`), { target: { value } });
    view.rerender(panel());
  };
  edit("计算编码", "difference");
  edit("计算公式", "");
  await select("插入字段", /本期读数/);
  expect(screen.getByLabelText("第2列 · 差值计算公式")).toHaveValue("{currentReading}");
  const area = screen.getByLabelText<HTMLTextAreaElement>("第2列 · 差值计算公式");
  area.setSelectionRange(3, 3);
  await select("插入字段", /上期读数/);
  expect(area).toHaveValue("{currentReading previousReading}");
  expect(screen.queryByText(/请选择运算符/)).toBeNull();
  expect(screen.queryByRole("button", { name: /^(减|撤销|清空|四舍五入)$/ })).toBeNull();
  edit("计算公式", "{currentReading - previousReading}");
  await select("小数位", /^2 位$/);
  expect(screen.getByText("10.00")).toBeVisible();
  expect(screen.getByText("200.00")).toBeVisible();
  const moved = structuredClone(current);
  const grid = moved.template.schemas.flat().find((c) => c.type === "table");
  if (!grid || !Array.isArray(grid.head)) throw Error("缺少表格");
  grid.head.reverse();
  expect(reconcileDraft(current, moved).fieldBindings.tables[table.name]?.columns[0]).toMatchObject(
    { code: "difference", precision: 2 },
  );
  view.rerender(<FieldReference {...props()} />);
  fireEvent.click(screen.getByRole("button", { name: "只读文本公式示例" }));
  expect(await screen.findByText(/reduce.*row\[1\].*toFixed/)).toBeVisible();
  view.rerender(panel());
  await select("取值方式", /固定内容/);
  edit("固定内容", "吨");
  expect(current.fieldBindings.tables[table.name]?.columns[1]).toEqual({
    type: "constant",
    value: "吨",
  });
});

it("映射错误按表格和列定位，显示在对应控件之后，未定位项保留在末尾", () => {
  const current = structuredClone(draft);
  const table = current.template.schemas.flat().find((c) => c.type === "table");
  if (!table || !Array.isArray(table.head)) throw Error("缺少表格");
  const binding = current.fieldBindings.tables[table.name];
  if (!binding) throw Error("缺少映射");
  binding.needsConfirmation = true;
  const issues = ["第一列提示", "第二列提示", "第一列提示"].map((reason, index) => ({
    component: table.name,
    kind: "rebind" as const,
    column: index === 1 ? 2 : 1,
    reason,
  }));
  render(
    <TableMappings
      session={{ draft: current } as DesignSession}
      fields={fieldsFor(current.sceneCode)}
      issues={[
        ...issues,
        { component: table.name, kind: "rebind", reason: "表格未绑定" },
        { component: "失效表", kind: "rebind", reason: "未定位提示" },
      ]}
    />,
  );
  for (const [i, message] of ["第一列提示", "第二列提示"].entries()) {
    const group = screen.getByRole("group", { name: `第${i + 1}列 · ${table.head[i]}` });
    expect(group.lastElementChild).toHaveTextContent(message);
    expect(group.lastElementChild).toHaveAttribute("role", "alert");
    expect(screen.getAllByText(message)).toHaveLength(1);
  }
  const source = screen.getByRole("combobox", { name: `${table.name}数据源` });
  const error = screen.getByText("表格未绑定");
  expect(source.closest('[data-slot="field"]')?.lastElementChild).toBe(error);
  expect(source).toHaveAccessibleDescription("表格未绑定");
  expect(screen.getByText(/未定位提示/).closest("section")).toBeNull();
});
