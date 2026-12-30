import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type PrintDraft, standardTemplates } from "@xpense/shared";
import { type Ref, useImperativeHandle } from "react";
import { expect, it, vi } from "vitest";
import { TemplateDesignerPage } from "./template-designer-page";

vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle" }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("./sample-preview", () => ({ SamplePreview: () => <p>只读版式</p> }));
vi.mock("./designer-canvas", () => ({
  DesignerCanvas: ({
    session,
    ref,
  }: {
    session: { draft: PrintDraft };
    ref: Ref<{ getDraft: () => PrintDraft }>;
  }) => {
    useImperativeHandle(ref, () => ({ getDraft: () => session.draft }), [session]);
    return <div>设计画布</div>;
  },
}));
function renderDesigner(create = false) {
  const row = standardTemplates()[0];
  if (!row) throw Error("缺少样单");
  const api = {
    list: vi.fn(),
    detail: vi.fn().mockResolvedValue({
      ...row.draft,
      id: row.id,
      version: 1,
      capabilities: { canUpdate: false, canCopy: false },
    }),
    fields: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue({ id: row.id, version: 1 }),
    delete: vi.fn(),
    update: vi.fn(),
    scenes: vi.fn(),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TemplateDesignerPage
        api={api}
        initial={create ? { mode: "new" } : { mode: "open", id: row.id }}
        rights={{ read: true, update: false, create, delete: false }}
        contextKey="test"
        onBack={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return api;
}
it("只读模板不给出保存入口", async () => {
  renderDesigner();
  await screen.findByText("只读版式");
  expect(screen.queryByText("另存为")).toBeNull();
  expect(screen.queryByText("保存")).toBeNull();
  expect(screen.queryByText("静态层")).toBeNull();
  expect(screen.queryByText("JSON")).toBeNull();
});

it("新增模板默认打开工具箱，模板设置仅在点击后打开", async () => {
  renderDesigner(true);
  await screen.findByText("设计画布");
  expect(screen.queryByRole("dialog", { name: "模板设置" })).toBeNull();
  const toggle = screen.getByRole("button", { name: "工具箱" });
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByLabelText("查找字段")).toBeVisible();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByLabelText("查找字段")).toBeNull();
  fireEvent.click(toggle);
  expect(screen.getByLabelText("查找字段")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "设置" }));
  expect(await screen.findByRole("dialog", { name: "模板设置" })).toBeVisible();
});

it("静态层编辑隔离正文，JSON 错误可修正，应用回到草稿并在再次编辑时保留", async () => {
  renderDesigner(true);
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  await screen.findByText("设计画布");
  click("静态层");
  expect(screen.getByRole("heading", { name: "编辑静态层" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "保存" })).toBeNull();
  click("结束编辑");
  click("JSON");
  const editor = await screen.findByRole("textbox", { name: "模板 JSON" });
  fireEvent.change(editor, { target: { value: "{" } });
  click("应用到画布");
  expect(await screen.findByRole("alert")).toHaveTextContent("JSON 格式错误");
  const template = { basePdf: { width: 190, height: 140, padding: [5, 5, 5, 5] }, schemas: [[]] };
  fireEvent.change(editor, { target: { value: JSON.stringify(template) } });
  click("格式化");
  await waitFor(() => expect(editor).toHaveValue(JSON.stringify(template, null, 2)));
  click("应用到画布");
  await screen.findByText(/未保存/);
  click("JSON");
  expect(await screen.findByRole("textbox", { name: "模板 JSON" })).toHaveValue(
    JSON.stringify(template, null, 2),
  );
});

it("放弃 JSON 修改保留已应用的静态层，仅在保存时提交完整草稿", async () => {
  const api = renderDesigner(true);
  await screen.findByText("设计画布");
  const click = async (name: string) =>
    fireEvent.click(await screen.findByRole("button", { name }));
  await click("设置");
  fireEvent.change(await screen.findByLabelText("模板名称"), { target: { value: "收款联" } });
  await click("完成");
  await click("JSON");
  const editor = () => screen.findByRole("textbox", { name: "模板 JSON" });
  const header = {
    type: "text",
    name: "header",
    readOnly: true,
    content: "第 {currentPage} 页",
    width: 30,
    height: 6,
    position: { x: 5, y: 0 },
  };
  const template = {
    basePdf: { width: 241, height: 140, padding: [5, 5, 5, 5], staticSchema: [header] },
    schemas: [[]],
  };
  fireEvent.change(await editor(), { target: { value: JSON.stringify(template) } });
  await click("应用到画布");
  await click("静态层");
  await click("结束编辑");
  await click("JSON");
  fireEvent.change(await editor(), { target: { value: "{}" } });
  await click("取消");
  await click("放弃修改");
  expect(api.create).not.toHaveBeenCalled();
  await click("保存");
  await waitFor(() =>
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ name: "收款联", template })),
  );
});

it("底图缺失时等待用户选择，明确选择 A4 后应用原组件", async () => {
  renderDesigner(true);
  await screen.findByText("设计画布");
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  click("JSON");
  const editor = await screen.findByLabelText("模板 JSON");
  const schemas = [
    [
      {
        type: "text",
        name: "No",
        content: "123",
        position: { x: 10, y: 25 },
        width: 50,
        height: 10,
      },
    ],
  ];
  fireEvent.change(editor, {
    target: {
      value: JSON.stringify({ schemas, columns: ["No"], basePdf: "__PDFME_ASSET__:asset_1" }),
    },
  });
  click("应用到画布");
  expect(await screen.findByLabelText("补充 PDF 底图")).toBeVisible();
  click("使用 A4 空白画布");
  await screen.findByText(/未保存/);
  click("JSON");
  const result = await screen.findByLabelText<HTMLTextAreaElement>("模板 JSON");
  expect(JSON.parse(result.value)).toEqual({
    basePdf: { width: 210, height: 297, padding: [0, 0, 0, 0] },
    schemas,
  });
});

it("重叠组件仅提示页码和名称，不禁用保存或预览", async () => {
  renderDesigner(true);
  await screen.findByText("设计画布");
  fireEvent.click(screen.getByRole("button", { name: "JSON" }));
  const field = {
    type: "text",
    readOnly: true,
    content: "文字",
    width: 25,
    height: 7,
    position: { x: 10, y: 10 },
  };
  const template = {
    basePdf: { width: 241, height: 140, padding: [5, 5, 5, 5] },
    schemas: [
      [
        { ...field, name: "标签" },
        { ...field, name: "编号" },
      ],
    ],
  };
  fireEvent.change(await screen.findByLabelText("模板 JSON"), {
    target: { value: JSON.stringify(template) },
  });
  fireEvent.click(screen.getByRole("button", { name: "应用到画布" }));
  expect(await screen.findByText(/第 1 页「标签」与「编号」边框重叠/)).toBeVisible();
  expect(screen.getByRole("button", { name: "保存" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "模拟预览" })).toBeEnabled();
});
