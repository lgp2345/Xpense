import { expect, it } from "vitest";
import { rankTemplates } from "./default-selection.js";

it("优先组织默认、系统默认、组织普通、系统普通，同组按排序和 ID", () => {
  const entries = [true, false].flatMap((isDefault) =>
    ["org", null].map((organizationId) => ({
      organizationId,
      isDefault,
      sortOrder: 0,
      id: String(organizationId) + isDefault,
    })),
  );
  for (let i = 0; i <= entries.length; i++)
    expect(entries.slice(i).reverse().sort(rankTemplates).at(0) ?? null).toEqual(
      entries[i] ?? null,
    );
  expect(
    ["c", "b", "a"]
      .map((id) => ({ id, isDefault: false, organizationId: null, sortOrder: id === "c" ? 0 : 1 }))
      .sort(rankTemplates)
      .map((r) => r.id),
  ).toEqual(["c", "a", "b"]);
});
