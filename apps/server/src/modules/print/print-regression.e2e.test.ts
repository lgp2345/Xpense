import { PDFDocument } from "@pdfme/pdf-lib";
import { table, text } from "@pdfme/schemas";
import { renderCases, renderDocument, sampleFor, standardTemplates } from "@xpense/shared";
import { afterEach, expect, it, vi } from "vitest";
import { loadNodeRuntime } from "./render/node-runtime.js";

afterEach(() => {
  vi.restoreAllMocks();
});
it("实际绘制时保留两位小数和带前导零的账单号", async () => {
  const draft = standardTemplates()[0]?.draft;
  if (!draft) throw Error("缺少模板");
  const data = sampleFor(draft.sceneCode, "zero");
  data.values.billNumber = "000057";
  const draw = vi.spyOn(text, "pdf");
  await renderDocument(await loadNodeRuntime(), draft, data);
  const values = draw.mock.calls.map(([p]) => p.value);
  expect(values).toContain("应收合计  ¥0.00");
  expect(values).toContain("账单编号  000057");
});
function checkPosition(y: number) {
  expect(Math.abs(y - 103)).toBeLessThanOrEqual(0.5);
}
it("检查合计栏坐标", () => {
  expect(() => checkPosition(104)).toThrow();
});
it("两种纸样逐页核对原生绘制行、金额、列宽和页尾", async () => {
  const rt = await loadNodeRuntime();
  const grid = vi.spyOn(table, "pdf"),
    draw = vi.spyOn(text, "pdf");
  const overlay = vi.spyOn(rt, "overlay");
  for (const c of renderCases()) {
    grid.mockClear();
    draw.mockClear();
    overlay.mockClear();
    const pdf = await PDFDocument.load(await renderDocument(rt, c.draft, c.data));
    expect(pdf.getPageCount()).toBe(c.heights.length);
    expect(grid.mock.calls).toHaveLength(c.heights.length);
    const rows: string[] = [];
    for (const [i, [{ schema, value }]] of grid.mock.calls.entries()) {
      const range = (schema as { __splitRange?: { start: number; end: number } }).__splitRange;
      const data: string[][] = JSON.parse(value);
      const name = c.kind === "empty" || c.widths.length === 7 ? 0 : 1;
      rows.push(...data.slice(range?.start, range?.end).map((row) => row[name] ?? ""));
      expect(schema.height).toBeCloseTo(c.heights[i] ?? 0, 1);
      expect(schema.headWidthPercentages).toEqual(c.widths);
      const x =
        schema.position.x +
        (schema.width * schema.headWidthPercentages.slice(0, -2).reduce((a, b) => a + b, 0)) / 100;
      expect(Math.abs(x - c.amountX)).toBeLessThanOrEqual(0.5);
    }
    expect(rows).toEqual(c.rows);
    const total = draw.mock.calls.filter(([p]) => p.schema.name === "标准应收");
    expect(total).toHaveLength(1);
    checkPosition(total[0]?.[0].schema.position.y ?? 0);
    expect(total[0]?.[0].value).toContain(c.data.values.receivableAmount);
    expect(
      overlay.mock.calls[0]?.[1]
        .filter((p) => p.components.some((n) => n.name === "收款人"))
        .map((p) => p.pageNumber),
    ).toEqual([c.heights.length]);
  }
}, 30000);
