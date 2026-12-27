import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { standardTemplates } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { TemplateDesignerPage } from "./template-designer-page";

vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle" }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("./sample-preview", () => ({ SamplePreview: () => <p>只读版式</p> }));
vi.mock("./designer-canvas", () => ({ DesignerCanvas: () => <div>设计画布</div> }));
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
    create: vi.fn(),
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
}
it("只读模板不给出保存入口", async () => {
  renderDesigner();
  await screen.findByText("只读版式");
  expect(screen.queryByText("另存为")).toBeNull();
  expect(screen.queryByText("保存")).toBeNull();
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
