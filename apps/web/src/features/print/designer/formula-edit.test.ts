import { expect, it } from "vitest";
import { appendFormulaField } from "./formula-edit";

it.each([
  ["", "{b}"],
  ["{}", "{b}"],
  ["{a}", "{a b}"],
  ["{a b  }", "{a b b}"],
  ["{a - }", "{a - b}"],
  ["a + c", "{a + c b}"],
])("在公式 %s 末尾追加字段，保留一对大括号", (text, expected) => {
  expect(appendFormulaField(text, "b")).toBe(expected);
});

it("追加后超过公式长度限制时不截断字段", () => {
  const text = "a".repeat(510);
  expect(appendFormulaField(text, "b")).toHaveLength(514);
  expect(appendFormulaField(text, "bc")).toBeNull();
});
