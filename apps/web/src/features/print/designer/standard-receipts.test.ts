import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import {
  inspectDraft,
  printTemplateSchema,
  renderDocument,
  sampleFor,
  standardTemplates,
} from "@xpense/shared";
import { afterEach, expect, it, vi } from "vitest";
import { loadBrowserRuntime, loadDesigner } from "./browser-runtime";

afterEach(() => {
  vi.unstubAllGlobals();
});
it("两张联单在原生设计器读写、重新导入后能生成 PDF", async () => {
  const font = await readFile(
    createRequire(import.meta.url).resolve("@xpense/shared/print/font.otf"),
  );
  vi.stubGlobal("fetch", async () => new Response(Uint8Array.from(font)));
  const mount = await loadDesigner();
  const rt = await loadBrowserRuntime();
  for (const { draft } of standardTemplates()) {
    const before = structuredClone(draft);
    const designer = mount({
      domContainer: document.createElement("div"),
      template: structuredClone(draft.template),
    });
    try {
      const copy = designer.getTemplate();
      const title = copy.schemas[0]?.[0];
      if (!title) throw new Error("缺少标题");
      title.position.x += 1;
      designer.updateTemplate(JSON.parse(JSON.stringify(copy)));
      const template = printTemplateSchema.parse(designer.getTemplate());
      expect(template.schemas[0]?.[0]?.position.x).toBe(6);
      expect(inspectDraft({ ...draft, template })).toEqual([]);
      expect(
        await rt.pageCount(
          await renderDocument(rt, { ...draft, template }, sampleFor(draft.sceneCode, "normal")),
        ),
      ).toBe(1);
      expect(draft).toEqual(before);
    } finally {
      designer.destroy();
    }
  }
}, 20000);
