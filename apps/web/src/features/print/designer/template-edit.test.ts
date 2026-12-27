import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import * as schemas from "@pdfme/schemas";
import {
  inspectDraft,
  renderDocument,
  sampleFor,
  selectPrintPlugins,
  standardTemplates,
} from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { loadBrowserRuntime } from "./browser-runtime";
import { blankDesign } from "./design-session";
import { applyStaticSchema, applyTemplateJson, staticCanvas } from "./template-edit";

const header = {
  type: "text",
  name: "header",
  content: "账单 {billNumber} 第 {currentPage} 页",
  position: { x: 5, y: 0 },
  width: 80,
  height: 5,
};
it("静态层只编辑单页，保留原正文、边距和列映射，支持清空", () => {
  const d = standardTemplates()[0]?.draft;
  if (!d) throw Error("缺少样单");
  const initial = structuredClone(d);
  const work = staticCanvas(d);
  expect(work.template.schemas).toEqual([[]]);
  work.template.schemas = [[header]];
  const next = applyStaticSchema(d, work.template);
  expect(next.template.basePdf.staticSchema).toEqual([{ ...header, readOnly: true }]);
  expect(next.template.schemas).toEqual(d.template.schemas);
  expect(next.fieldBindings).toEqual(d.fieldBindings);
  expect(d).toEqual(initial);
  expect(applyStaticSchema(next, staticCanvas(d).template)).toEqual(d);
  work.template.schemas.push([]);
  expect(() => applyStaticSchema(d, work.template)).toThrow(/一页/);
});
it("JSON 提交后保留业务设置，表头移动同步列映射", async () => {
  const d = standardTemplates()[0]?.draft;
  if (!d) throw Error("缺少样单");
  const template = structuredClone(d.template);
  const table = template.schemas.flat().find((c) => c.type === "table");
  if (!table || !Array.isArray(table.head)) throw Error("缺少表格");
  table.head.reverse();
  template.basePdf.staticSchema = [{ ...header, readOnly: true }];
  const next = await applyTemplateJson(d, JSON.stringify({ ...template, pdfmeVersion: "6.2.8" }));
  expect(next.template).toEqual(template);
  expect(next.fieldBindings.tables[table.name]?.columns).toEqual(
    d.fieldBindings.tables[table.name]?.columns.slice().reverse(),
  );
  expect(next.paginationSettings).toEqual(d.paginationSettings);
  expect(next.name).toBe(d.name);
});
it("错误 JSON、危险资源、越权配置和非法组件均不能改变原草稿", async () => {
  const { draft } = blankDesign();
  const { basePdf } = draft.template;
  for (const source of [
    "{",
    JSON.stringify({ ...draft.template, enabled: true }),
    JSON.stringify({ basePdf, schemas: [] }),
    ...[
      { type: "iframe" },
      { type: "image", content: "https://invalid.example" },
      { rotate: "bad" },
      { readOnly: true, content: "{1+2}" },
    ].map((patch) => JSON.stringify({ basePdf, schemas: [[{ ...header, ...patch }]] })),
  ]) {
    await expect(applyTemplateJson(draft, source)).rejects.toThrow();
  }
  expect(draft).toEqual(blankDesign().draft);
});

it("分开两张画布的默认组件名，重复编辑时保留静态名称", () => {
  const { draft } = blankDesign();
  const fixed = { ...header, content: "固定标题", name: "字段1", readOnly: true };
  draft.template.schemas = [[fixed]];
  const work = staticCanvas(draft);
  work.template.schemas = [[fixed]];
  const next = applyStaticSchema(draft, work.template);
  expect(next.template.basePdf.staticSchema?.[0]?.name).toBe("静态字段1");
  expect(applyStaticSchema(next, staticCanvas(next).template)).toEqual(next);
});

it("Playground 全部原生组件均能从静态画布返回、导出和重新应用 JSON", async () => {
  const { draft } = blankDesign();
  const canvas = staticCanvas(draft);
  canvas.template.schemas = [
    Object.entries(selectPrintPlugins(schemas)).map(([name, plugin]) =>
      JSON.parse(JSON.stringify({ ...plugin.propPanel.defaultSchema, name })),
    ),
  ];
  const next = applyStaticSchema(draft, canvas.template);
  const restored = await applyTemplateJson(draft, JSON.stringify(next.template));
  expect(restored.template.basePdf.staticSchema).toHaveLength(20);
  expect(restored.template).toEqual(next.template);
  expect(inspectDraft(restored)).toEqual([]);
  const font = await readFile(
    createRequire(import.meta.url).resolve("@xpense/shared/print/font.otf"),
  );
  vi.stubGlobal("fetch", async () => new Response(Uint8Array.from(font)));
  try {
    const runtime = await loadBrowserRuntime();
    const bytes = await renderDocument(runtime, restored, sampleFor(restored.sceneCode, "normal"));
    expect(await runtime.pageCount(bytes)).toBe(1);
  } finally {
    vi.unstubAllGlobals();
  }
}, 20000);
