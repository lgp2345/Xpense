import { PDFDocument } from "@pdfme/pdf-lib";
import { renderDocument, sampleFor, standardTemplates } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { loadNodeRuntime } from "./node-runtime.js";

it("实际生成单联、空表、长中文和跨页明细，纸型始终为241×140毫米", async () => {
  const rt = await loadNodeRuntime();
  for (const { draft } of standardTemplates()) {
    for (const kind of ["normal", "empty", "long", "multi"] as const) {
      const pdf = await PDFDocument.load(
        await renderDocument(rt, draft, sampleFor(draft.sceneCode, kind)),
      );
      if (kind === "multi") expect(pdf.getPageCount()).toBeGreaterThan(1);
      else if (kind !== "long") expect(pdf.getPageCount()).toBe(1);
      for (const page of pdf.getPages()) {
        expect((page.getWidth() * 25.4) / 72).toBeCloseTo(241, 1);
        expect((page.getHeight() * 25.4) / 72).toBeCloseTo(140, 1);
      }
    }
  }
}, 20000);
it("外币仅替换标准表头与金额标签，保留用户改名及原始画布", async () => {
  const rt = await loadNodeRuntime();
  const generate = vi.spyOn(rt, "generate");
  for (const { draft } of standardTemplates()) {
    const data = sampleFor(draft.sceneCode, "normal");
    data.values.currencyCode = "USD";
    const grid = draft.template.schemas.flat().find((c) => c.type === "table");
    if (!grid || !Array.isArray(grid.head)) throw Error("缺表");
    for (const custom of [false, true]) {
      if (custom) grid.head[grid.head.indexOf("金额（元）")] = "自定义金额";
      const before = structuredClone(draft);
      generate.mockClear();
      await renderDocument(rt, draft, data);
      const nodes = generate.mock.calls.flatMap(([job]) => job.template.schemas.flat());
      expect(nodes.find((c) => c.type === "table")?.head).toContain(
        custom ? "自定义金额" : "金额（美元）",
      );
      expect(nodes.map((c) => c.content).join("")).not.toMatch(/人民币|¥/);
      expect(nodes.map((c) => c.content)).toContain("—");
      expect(draft).toEqual(before);
    }
  }
});
