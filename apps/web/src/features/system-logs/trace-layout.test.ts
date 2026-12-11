import { expect, it } from "vitest";
import { layoutTrace } from "./trace-layout";

const node = (spanId: string, parentSpanId: string | null, start: number, durationMs: number) => ({
  spanId,
  parentSpanId,
  startedAt: new Date(start).toISOString(),
  durationMs,
});
it("乱序并行按实际时间定位，孤儿、重复、环和零耗时均可展示", () => {
  const rows = layoutTrace([
    node("b", "a", 20, 10),
    node("a", null, 0, 40),
    node("c", "a", 20, 0),
    node("d", "missing", 0, 0),
    node("e", "f", 0, 1),
    node("f", "e", 0, 1),
    node("a", null, 0, 40),
  ]);
  expect(rows).toHaveLength(6);
  expect(rows.find((row) => row.node.spanId === "b")).toMatchObject({
    depth: 1,
    left: 50,
    width: 25,
  });
  expect(rows.find((row) => row.node.spanId === "d")?.partial).toBe(true);
  expect(rows.every((row) => Number.isFinite(row.width))).toBe(true);
});
