import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { type PrintDraft, renderDocument, sampleFor } from "@xpense/shared";
import { afterEach, expect, it, vi } from "vitest";
import { loadBrowserRuntime } from "./browser-runtime";

afterEach(() => {
  vi.unstubAllGlobals();
});
it("浏览器按原始画布页数限制，透明页尾层只叠加到末页", async () => {
  const font = await readFile(
    createRequire(import.meta.url).resolve("@xpense/shared/print/font.otf"),
  );
  vi.stubGlobal("fetch", async () => new Response(Uint8Array.from(font)));
  const rt = await loadBrowserRuntime();
  const text = (name: string, y = 5) => ({
    type: "text",
    name,
    position: { x: 5, y },
    width: 100,
    height: 12,
    readOnly: true,
    content: name,
  });
  const draft: PrintDraft = {
    name: "模板",
    sceneCode: "rental.bill.collection",
    enabled: true,
    isDefault: false,
    remark: null,
    sortOrder: 0,
    template: {
      basePdf: { width: 241, height: 140, padding: [5, 5, 5, 5] },
      schemas: [[text("第一页")], [text("第二页"), text("签字", 110)]],
    },
    fieldBindings: { tables: {} },
    paginationSettings: {
      overflow: "limit",
      repeatHead: true,
      showPageNumber: false,
      totals: { names: [], mode: "last" },
      signatures: { names: ["签字"], mode: "last" },
    },
  };
  draft.template.basePdf.staticSchema = [{ ...text("表单编号", 80), content: "编号 {billNumber}" }];
  const generate = vi.spyOn(rt, "generate");
  const overlay = vi.spyOn(rt, "overlay");
  const bytes = await renderDocument(rt, draft, sampleFor(draft.sceneCode, "normal"));
  expect(await rt.pageCount(bytes)).toBe(2);
  expect(generate.mock.calls[0]?.[0].template.basePdf.staticSchema?.[0]?.content).toBe(
    `编号 ${sampleFor(draft.sceneCode, "normal").values.billNumber}`,
  );
  expect(generate.mock.calls[1]?.[0].template.basePdf.staticSchema).toBeUndefined();
  draft.template.schemas = [[]];
  draft.paginationSettings.signatures.names = [];
  expect(
    await rt.pageCount(await renderDocument(rt, draft, sampleFor(draft.sceneCode, "normal"))),
  ).toBe(1);
  expect(overlay.mock.calls[0]?.[1].map((p) => p.pageNumber)).toEqual([2]);
});
