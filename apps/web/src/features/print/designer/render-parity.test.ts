import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { table, text } from "@pdfme/schemas";
import { renderCases, renderDocument } from "@xpense/shared";
import { afterEach, expect, it, vi } from "vitest";
import { loadBrowserRuntime } from "./browser-runtime";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("浏览器插件使用相同纸样基准，金额、页尾与断行位置一致", async () => {
  const font = await readFile(
    createRequire(import.meta.url).resolve("@xpense/shared/print/font.otf"),
  );
  vi.stubGlobal("fetch", async () => new Response(Uint8Array.from(font)));
  const rt = await loadBrowserRuntime();
  const draw = vi.spyOn(text, "pdf"),
    grid = vi.spyOn(table, "pdf"),
    overlay = vi.spyOn(rt, "overlay");
  for (const c of renderCases()) {
    draw.mockClear();
    grid.mockClear();
    overlay.mockClear();
    const bytes = await renderDocument(rt, c.draft, c.data);
    expect(await rt.pageCount(bytes)).toBe(c.heights.length);
    expect(grid.mock.calls.map(([p]) => p.schema.headWidthPercentages)).toEqual(
      c.heights.map(() => c.widths),
    );
    const rows = grid.mock.calls.flatMap(([p], i) => {
      expect(p.schema.height).toBeCloseTo(c.heights[i] ?? 0, 1);
      const range = (p.schema as { __splitRange?: { start: number; end: number } }).__splitRange;
      return (JSON.parse(p.value) as string[][])
        .slice(range?.start, range?.end)
        .map((row) => row[c.kind === "empty" || c.widths.length === 7 ? 0 : 1]);
    });
    expect(rows).toEqual(c.rows);
    const total = draw.mock.calls.find(([p]) => p.schema.name === "标准应收")?.[0];
    expect(total?.value).toContain(c.data.values.receivableAmount);
    expect(Math.abs((total?.schema.position.y ?? 0) - 103)).toBeLessThanOrEqual(0.5);
    expect(
      overlay.mock.calls[0]?.[1]
        .filter((p) => p.components.some((n) => n.name === "标准应收"))
        .map((p) => p.pageNumber),
    ).toEqual([c.heights.length]);
  }
}, 30000);
