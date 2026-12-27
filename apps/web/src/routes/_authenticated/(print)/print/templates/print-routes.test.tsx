import { expect, it } from "vitest";
import { printRights, validateCopySearch } from "@/features/print/print-route";

it("仅新增不能查看和复制，来源版本必须匹配", () => {
  expect(printRights("organization", ["print_templates:create"])).toEqual({
    create: true,
    read: false,
    update: false,
    delete: false,
  });
  const sourceId = "632803c7-3fce-43be-886b-0ad82eb7d301";
  expect(validateCopySearch({ sourceId, version: "2" })).toEqual({ sourceId, version: 2 });
  expect(() => validateCopySearch({ sourceId })).toThrow();
  expect(() => validateCopySearch({ sourceId: "wrong", version: 1 })).toThrow();
});
