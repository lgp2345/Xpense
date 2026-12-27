import type { BlankPdf } from "@pdfme/common";
import { Designer } from "@pdfme/ui";
import { waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { loadDesigner } from "./browser-runtime";

vi.mock("@pdfme/ui", () => ({ Designer: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("表格内切换单元格仍可编辑，进入右侧名称框时结束编辑，重绘后不再抢焦点", async () => {
  vi.stubGlobal("fetch", async () => new Response());
  const mount = await loadDesigner();
  const domContainer = document.createElement("div");
  const rootElement = document.createElement("div");
  const sidebar = document.createElement("div");
  sidebar.className = "pdfme-designer-right-sidebar";
  const name = document.createElement("input");
  sidebar.append(name);
  domContainer.append(rootElement, sidebar);
  document.body.append(domContainer);
  const basePdf: BlankPdf = { width: 241, height: 140, padding: [5, 5, 5, 5] };
  try {
    mount({ domContainer, template: { basePdf, schemas: [[]] } });
    const table = vi.mocked(Designer).mock.calls[0]?.[0].plugins?.Table;
    if (!table) throw new Error("未注册表格插件");
    const schema = { ...table.propPanel.defaultSchema, name: "x1" };
    const stopEditing = vi.fn();
    const props = {
      rootElement,
      schema,
      basePdf,
      value: schema.content ?? "[]",
      scale: 1,
      options: {},
      theme: { colorPrimary: "blue", colorPrimaryBg: "white", colorWhite: "white" },
      i18n: (key: string) => key,
      _cache: new Map(),
      stopEditing,
    };
    await table.ui({ ...props, mode: "designer" });
    const cells = () => rootElement.querySelectorAll<HTMLElement>("[tabindex]");
    await waitFor(() => expect(cells().length).toBeGreaterThan(1));
    cells()[0]?.focus();
    cells()[1]?.click();
    await waitFor(() => expect(cells()[1]).toHaveFocus());
    expect(stopEditing).not.toHaveBeenCalled();
    name.focus();
    expect(stopEditing).toHaveBeenCalledOnce();
    rootElement.dispatchEvent(new Event("beforeRemove"));
    await table.ui({ ...props, mode: "viewer", schema: { ...schema, name: "x12" } });
    expect(name).toHaveFocus();
    name.blur();
    name.focus();
    expect(stopEditing).toHaveBeenCalledOnce();
  } finally {
    domContainer.remove();
  }
});
