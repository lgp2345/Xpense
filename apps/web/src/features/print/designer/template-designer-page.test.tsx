import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { standardTemplates } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { TemplateDesignerPage } from "./template-designer-page";

vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle" }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("./sample-preview", () => ({ SamplePreview: () => <p>只读版式</p> }));
it("只读模板不给出保存入口", async () => {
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
        initial={{ mode: "open", id: row.id }}
        rights={{ read: true, update: false, create: false, delete: false }}
        contextKey="test"
        onBack={vi.fn()}
      />
    </QueryClientProvider>,
  );
  await screen.findByText("只读版式");
  expect(screen.queryByText("另存为")).toBeNull();
  expect(screen.queryByText("保存")).toBeNull();
});
