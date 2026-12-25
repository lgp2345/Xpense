import { basicLayout } from "@xpense/shared";
import { expect, it } from "vitest";
import { sample } from "./document-types/receipt/sample";
import { pages } from "./pagination";

it.each([58, 80, 148, 210, 241])("宽度 %i 续页无重复、无截断，末页有签收", (width) => {
  const data = sample(15);
  const result = pages({ ...basicLayout, width, height: width < 100 ? null : 140 }, data);
  expect(
    result
      .flatMap((p) => p.blocks)
      .filter((b) => b.kind === "item")
      .map((b) => b.index),
  ).toEqual(data.lines.map((_, i) => i));
  expect(JSON.stringify(result.at(-1))).toContain("签收");
  expect(JSON.stringify(result)).toContain("¥0.00");
  if (width < 100) expect(result).toHaveLength(1);
  else expect(result.length).toBeGreaterThan(1);
  for (const page of result)
    if (page.blocks.some((b) => b.kind === "item"))
      expect(page.blocks.some((b) => b.kind === "header")).toBe(true);
});
it("两项明细和刚好装满的纸张不产生空白页", () => {
  const result = pages(basicLayout, sample(2));
  expect(result).toHaveLength(1);
  const height = (result[0]?.used ?? 0) + basicLayout.margin * 2;
  expect(pages({ ...basicLayout, height }, sample(2))).toHaveLength(1);
});
