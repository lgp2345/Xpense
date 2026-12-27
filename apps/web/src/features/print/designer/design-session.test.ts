import { standardTemplates } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { loadDesign } from "./design-session";

it("复制仅取已保存版本，剥离审计信息并独立编辑", async () => {
  const first = standardTemplates()[0];
  if (!first) throw Error("缺少模板");
  const saved = {
    ...first.draft,
    id: first.id,
    version: 2,
    updatedBy: "管理员",
    capabilities: { canCopy: true },
  };
  const api = { detail: vi.fn().mockResolvedValue(saved) };
  const copy = await loadDesign(
    api,
    { mode: "copy", id: first.id, version: 2 },
    { read: true, update: false, create: true, delete: false },
  );
  expect(copy.draft).toMatchObject({
    name: "标准账单收款单（副本）",
    enabled: false,
    isDefault: false,
    sortOrder: 0,
  });
  expect(copy.draft.template).toEqual(saved.template);
  expect(copy.draft.template).not.toBe(saved.template);
  expect(copy.draft).not.toHaveProperty("updatedBy");
  expect(copy.source).toEqual({ id: first.id, version: 2 });
  await expect(
    loadDesign(
      api,
      { mode: "copy", id: first.id, version: 1 },
      { read: true, update: false, create: true, delete: false },
    ),
  ).rejects.toThrow();
});
