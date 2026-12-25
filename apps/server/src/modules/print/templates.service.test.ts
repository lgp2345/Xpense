import { basicLayout } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { TemplatesService } from "./templates.service.js";

const row = {
  id: "a",
  propertyId: null,
  organizationId: "o",
  name: "收款单",
  revision: 3,
  published: 2,
  draft: basicLayout,
  updatedBy: "甲",
  updatedAt: new Date(),
};
function setup() {
  const values = vi.fn();
  const set = vi.fn(() => ({ where: vi.fn() }));
  const tx = { insert: () => ({ values }), update: () => ({ set }) };
  const repo = {
    lock: vi.fn(),
    initialize: vi.fn(),
    actor: () => "乙",
    list: () => [row],
    version: () => ({ ...basicLayout, fontSize: 12 }),
  };
  const access = { assertPermission: vi.fn() };
  const service = new TemplatesService(
    { run: (fn: (t: unknown) => unknown) => fn(tx) } as never,
    repo as never,
    access as never,
  );
  return { service, values, set, access };
}
const auth = {
  isSuperAdmin: true,
  organizationId: "o",
  userId: "u",
  sessionId: "s",
  permissions: [],
};
const base = { id: "a", revision: 3, propertyId: null };
it("旧修订保存被拒绝且保留更新者", async () => {
  const { service, set } = setup();
  await expect(
    service.run(auth, { ...base, action: "save", revision: 2, name: "新", layout: basicLayout }),
  ).rejects.toThrow("甲");
  expect(set).not.toHaveBeenCalled();
});
it("恢复仅更新草稿，发布追加 v3 并校验发布权限", async () => {
  const { service, values, set, access } = setup();
  await service.run(auth, { ...base, action: "restore", version: 1 });
  expect(set).toHaveBeenCalledWith(
    expect.objectContaining({ revision: 4, draft: expect.objectContaining({ fontSize: 12 }) }),
  );
  expect(values).not.toHaveBeenCalled();
  await service.run(auth, { ...base, action: "publish" });
  expect(access.assertPermission).toHaveBeenCalledWith(auth, "print_templates:publish");
  expect(values).toHaveBeenCalledWith(expect.objectContaining({ version: 3 }));
});
