import { expect, it } from "vitest";
import { available, canManage } from "./print-policy.js";

const org = {
  id: "a",
  enabled: true,
  published: 1,
  propertyId: null,
  organizationId: "org",
  isDefault: true,
};
const local = { ...org, id: "b", propertyId: "house" };
const other = { ...local, id: "c", propertyId: "other" };
const list = [
  org,
  local,
  other,
  { ...org, id: "foreign", organizationId: "foreign" },
  { ...org, id: "draft", published: 0 },
];
it("限定组织和房产，门店默认优先，停用后回退", () => {
  expect(available(list, "org", "house", [])).toEqual([
    { ...local, isDefault: true },
    { ...org, isDefault: false },
  ]);
  expect(available([org, { ...local, enabled: false }], "org", "house", [])).toEqual([org]);
  expect(available(list, "org", "other", ["a"])).toEqual([other]);
  expect(available([org], "org", "house", ["a"])).toEqual([]);
});
it("组织管理和门店管理独立授权", () => {
  const auth = { isSuperAdmin: false, permissions: ["print_templates:property" as const] };
  expect(canManage(auth, null)).toBe(false);
  expect(canManage(auth, "house")).toBe(false);
  expect(
    canManage({ ...auth, permissions: [...auth.permissions, "rental_properties:read"] }, "house"),
  ).toBe(true);
});
