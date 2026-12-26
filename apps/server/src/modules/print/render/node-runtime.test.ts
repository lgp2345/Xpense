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
