import { expect, it } from "vitest";
import { loadNodeRuntime } from "./node-runtime.js";

it("真实生成中文联单，按字形映射检查缺字", async () => {
  const runtime = await loadNodeRuntime();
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

it("套打输出保留 PDF 底图和纸张，拒绝伪造的画布尺寸", async () => {
  const { PDFDocument, PDFName } = await import("@pdfme/pdf-lib");
  const doc = await PDFDocument.create();
  doc.addPage([360, 720]).drawText("invoice");
  const runtime = await loadNodeRuntime();
  const template = {
    backgroundPdf: await doc.saveAsBase64({ dataUri: true }),
    basePdf: { width: 127, height: 254, padding: [0, 0, 0, 0] as [number, number, number, number] },
    schemas: [
      [{ name: "title", type: "text", width: 100, height: 10, position: { x: 10, y: 20 } }],
    ],
  };
  const bytes = await runtime.generate({ template, inputs: [{ title: "收款" }] });
  const page = (await PDFDocument.load(bytes)).getPage(0);
  expect(page.getWidth()).toBeCloseTo(360, 1);
  expect(page.node.Resources()?.lookup(PDFName.of("XObject"))?.toString()).toMatch(/\d+ 0 R/);
  template.basePdf.width = 200;
  await expect(runtime.generate({ template, inputs: [{ title: "收款" }] })).rejects.toThrow(/尺寸/);
});

it("长账单编号按 pdfme 的 visible 保持原高，expand 才增高", async () => {
  const runtime = await loadNodeRuntime();
  for (const overflow of ["visible", "expand"]) {
    const job = {
      template: {
        basePdf: {
          width: 241,
          height: 140,
          padding: [5, 5, 5, 5] as [number, number, number, number],
        },
        schemas: [
          [
            {
              name: "billNumber",
              type: "text",
              width: 26.19,
              height: 6.88,
              position: { x: 10, y: 10 },
              fontSize: 12,
              overflow,
            },
          ],
        ],
      },
      inputs: [{ billNumber: "RB-2026-000022" }] as [{ billNumber: string }],
    };
    const height = (await runtime.layout(job))[0]?.[0]?.height;
    if (overflow === "visible") expect(height).toBe(6.88);
    else expect(height).toBeGreaterThan(6.88);
    expect(await runtime.pageCount(await runtime.generate(job))).toBe(1);
  }
});
