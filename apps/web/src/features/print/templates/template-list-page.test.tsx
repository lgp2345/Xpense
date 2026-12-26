import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TemplateListPage } from "./template-list-page";
import { validateTemplateSearch } from "./template-search";

it("组织仅复制系统项，表格带修改人，提交后才应用查询", async () => {
  const item = {
    id: "id",
    version: 3,
    name: "系统样单",
    sceneCode: "rental.bill.deposit",
    source: "system",
    width: 241,
    height: 140,
    enabled: true,
    isDefault: true,
    sortOrder: 0,
    updatedBy: "管理员",
    updatedAt: new Date().toISOString(),
    capabilities: { canCopy: true, canUpdate: false, canDelete: false },
  };
  const api = {
    list: vi.fn().mockResolvedValue({ items: [item], total: 1 }),
    detail: vi.fn(),
    scenes: vi.fn(),
    fields: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    create: vi.fn(),
  };
  const onCopy = vi.fn(),
    onSearchChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TemplateListPage
        space="organization"
        api={api}
        contextKey="s"
        search={validateTemplateSearch({})}
        onSearchChange={onSearchChange}
        onOpen={vi.fn()}
        onCopy={onCopy}
        onCreate={vi.fn()}
        rights={{ read: true, create: true, update: true, delete: true }}
      />
    </QueryClientProvider>,
  );
  expect(await screen.findByRole("columnheader", { name: "修改人" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "设为默认" })).toBeNull();
  expect(screen.queryByRole("button", { name: "删除" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "复制" }));
  expect(onCopy).toHaveBeenCalledWith({ id: "id", version: 3 });
  fireEvent.change(screen.getByLabelText("模板名称"), { target: { value: "押金" } });
  expect(onSearchChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "查询" }));
  await vi.waitFor(() =>
    expect(onSearchChange).toHaveBeenCalledWith({ page: 1, pageSize: 20, name: "押金" }),
  );
});
