import { PDFDocument } from "@pdfme/pdf-lib";
import { checkBoxes, renderCases, renderDocument } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { loadNodeRuntime } from "./node-runtime.js";

function rejectScaledSheet({ width, height }: { width: number; height: number }) {
  return Math.abs(width - 241) > 0.1 || Math.abs(height - 140) > 0.1;
}
it("识别95%缩放", () => expect(rejectScaledSheet({ width: 228.95, height: 133 })).toBe(true));
it("两张横向联单每个逻辑页只输出一次，页盒与正文、页尾均在纸内", async () => {
  const rt = await loadNodeRuntime();
  const layout = vi.spyOn(rt, "layout");
  for (const { draft, data, heights } of renderCases()) {
    layout.mockClear();
    const pdf = await PDFDocument.load(await renderDocument(rt, draft, data));
    expect(pdf.getPages()).toHaveLength(heights.length);
    for (const page of pdf.getPages()) {
      const { width, height } = page.getSize();
      expect(rejectScaledSheet({ width: (width * 25.4) / 72, height: (height * 25.4) / 72 })).toBe(
        false,
      );
    }
    for (const result of layout.mock.results) {
      for (const boxes of await result.value) checkBoxes(boxes, draft.template.basePdf);
    }
  }
}, 30000);
