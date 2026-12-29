import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { afterEach, expect, it, vi } from "vitest";
import { loadBrowserRuntime } from "./browser-runtime";

afterEach(() => {
  vi.unstubAllGlobals();
});
it("真实生成中文联单，按字形映射检查缺字", async () => {
  const bytesOnDisk = await readFile(
    createRequire(import.meta.url).resolve("@xpense/shared/print/font.otf"),
  );
  const request = vi.fn(async () => new Response(Uint8Array.from(bytesOnDisk)));
  vi.stubGlobal("fetch", request);
  const runtime = await loadBrowserRuntime();
  expect(request).toHaveBeenCalledWith(expect.stringContaining("NotoSansCJKsc-Regular.otf"));
  const text = "账單 贰貳 仟 伍 元 圆 整 −12.30 ¥ $ —";
  expect(runtime.missingGlyphs(text)).toEqual([]);
  expect(runtime.missingGlyphs("账\u{10FFFF}")).toEqual(["\u{10FFFF}"]);
  const bytes = await runtime.generate({
    template: {
      basePdf: { width: 241, height: 140, padding: [5, 5, 5, 5] },
      schemas: [
        [{ name: "title", type: "text", width: 200, height: 10, position: { x: 10, y: 10 } }],
      ],
    },
    inputs: [{ title: text }],
  });
  expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
  expect(await runtime.pageCount(bytes)).toBe(1);
});

it("原生 Designer 默认收起字段列表且仅返回完整模板，不能通过同名表头推断被移动的列", async () => {
  const bytes = await readFile(
    createRequire(import.meta.url).resolve("@xpense/shared/print/font.otf"),
  );
  vi.stubGlobal("fetch", async () => new Response(Uint8Array.from(bytes)));
  const { loadDesigner } = await import("./browser-runtime");
  const mount = await loadDesigner();
  const { table } = await import("@pdfme/schemas");
  const domContainer = document.createElement("div");
  const schema = { ...table.propPanel.defaultSchema, name: "detailGrid", head: ["A", "A", "B"] };
  const template = {
    basePdf: { width: 241, height: 140, padding: [5, 5, 5, 5] as [number, number, number, number] },
    schemas: [[schema]],
  };
  const designer = mount({ domContainer, template });
  try {
    expect(designer.getOptions().sidebarOpen).toBe(false);
    const changed = vi.fn();
    designer.onChangeTemplate(changed);
    const renamed = { ...schema, name: "renamed" };
    designer.updateTemplate({ ...template, schemas: [[renamed]] });
    designer.updateTemplate({ ...template, schemas: [[{ ...renamed, head: ["A", "A", "B"] }]] });
    designer.updateTemplate({ ...template, schemas: [[renamed, { ...renamed, name: "copy" }]] });
    expect(changed.mock.calls[0]).toEqual([{ ...template, schemas: [[renamed]] }]);
    expect(changed.mock.calls[1]).toEqual(changed.mock.calls[0]);
    expect(changed.mock.calls[2]?.[0].schemas[0]).toHaveLength(2);
  } finally {
    designer.destroy();
  }
  expect(() => designer.getTemplate()).toThrow();
});

it("普通路由和共享入口不引入设计器、生成器及字体", async () => {
  const sources = await Promise.all(
    [
      "src/routes/login.tsx",
      "src/routes/_authenticated.tsx",
      "src/features/rental/bills/bills-page.tsx",
      "../../packages/shared/src/index.ts",
    ].map((path) => readFile(path, "utf8")),
  );
  for (const source of sources) expect(source).not.toMatch(/@pdfme\/|\/print\/designer\/|\.otf/);
});

it("字体资源请求失败时阻止模拟生成", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
  await expect(loadBrowserRuntime()).rejects.toThrow("打印字体加载失败");
});

it("Vite 可冷启动并解析设计器及其浏览器依赖", async () => {
  const { createServer } = await import("vite");
  const server = await createServer({
    cacheDir: "node_modules/.vite-print-test",
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { force: true, entries: [] },
  });
  try {
    const entry = await server.transformRequest("/src/features/print/designer/browser-runtime.ts");
    const imports = [...(entry?.code ?? "").matchAll(/import\(\s*["'](\/[^"']+)["']\s*\)/g)];
    const ui = imports.find((match) => match[1]?.includes("ui"))?.[1];
    if (!ui) throw new Error("未识别设计器分包");
    const designer = await server.transformRequest(ui);
    expect(designer?.code).toContain("Designer");
    expect(designer?.code).not.toContain("__vite-browser-external");
  } finally {
    await server.close();
  }
}, 30000);

it("导入的 PDF 底图经设计器读取后可模拟预览并保留背景", async () => {
  const { PDFDocument, PDFName } = await import("@pdfme/pdf-lib");
  const { blankDesign } = await import("./design-session");
  const { applyTemplateJson } = await import("./template-edit");
  const { mountDesigner } = await import("./designer-loader");
  const { renderDocument, sampleFor } = await import("@xpense/shared");
  const doc = await PDFDocument.create();
  doc.addPage([360, 720]).drawText("Invoice");
  const basePdf = await doc.saveAsBase64({ dataUri: true });
  const schemas = [
    [
      {
        name: "title",
        type: "text",
        content: "收款单",
        readOnly: true,
        position: { x: 10, y: 20 },
        width: 80,
        height: 12,
      },
    ],
  ];
  const draft = await applyTemplateJson(blankDesign().draft, JSON.stringify({ basePdf, schemas }));
  const font = await readFile(
    createRequire(import.meta.url).resolve("@xpense/shared/print/font.otf"),
  );
  vi.stubGlobal("fetch", async () => new Response(Uint8Array.from(font)));
  const designer = await mountDesigner(document.createElement("div"), {
    draft,
    change: vi.fn(),
    revision: 1,
  });
  try {
    const current = designer.getDraft();
    expect(current.template.backgroundPdf).toBe(basePdf);
    const bytes = await renderDocument(
      await loadBrowserRuntime(),
      current,
      sampleFor(current.sceneCode, "normal"),
    );
    const page = (await PDFDocument.load(bytes)).getPage(0);
    expect(page.getWidth()).toBeCloseTo(360, 1);
    expect(
      page.node
        .Resources()
        ?.lookup(PDFName.of("XObject"))
        ?.toString()
        .match(/\d+ 0 R/g),
    ).toHaveLength(2);
  } finally {
    designer.destroy();
  }
}, 20000);
