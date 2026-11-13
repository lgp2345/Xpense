import { expect, it } from "vitest";
import { PERSONAL_CATEGORIES } from "./personal-bookkeeping.js";

it("provides stable distinct income and expense categories", () => {
  expect(PERSONAL_CATEGORIES.filter((c) => c.kind === "income")).toHaveLength(3);
  expect(PERSONAL_CATEGORIES.filter((c) => c.kind === "expense")).toHaveLength(8);
  expect(new Set(PERSONAL_CATEGORIES.map((c) => c.key)).size).toBe(11);
});
