import { basicLayout } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { ReceiptsService } from "./receipts.service.js";

const auth = {
  organizationId: "org",
  userId: "u",
  sessionId: "s",
  permissions: [],
  isSuperAdmin: false,
};
const input = { receiptId: "cash", templateId: "t" };
function fixture() {
  const row = {
    propertyId: "p",
    contractId: "contract",
    revokedAt: null as Date | null,
    spaces: [],
    lines: [{ label: "房租", amountMinor: 100 }],
    amountMinor: 80,
    dueMinor: 100,
    receiptNumber: "RC-2026-000001",
  };
  const templates = [{ id: "t", published: 1, creator: "甲" }];
  const repo = {
    lock: vi.fn(),
    property: () => ({ name: "门店" }),
    choices: () => templates,
    version: () => basicLayout,
  };
  const receipts = {
    source: () => row,
    find: vi.fn(),
    save: vi.fn().mockResolvedValue({ id: "saved" }),
  };
  const access = { assertPermission: vi.fn() };
  const service = new ReceiptsService(
    { run: (op: (t: unknown) => unknown) => op({}) } as never,
    repo as never,
    receipts as never,
    access as never,
  );
  return { service, receipts, row, templates, access };
}
it("明细更名要求重新确认，重复确认返回原快照，撤销后只读", async () => {
  const { service, receipts, row, access } = fixture();
  const first = await service.run(auth, { ...input, action: "preview" });
  const confirm = (token = "") => service.run(auth, { ...input, action: "confirm", token });
  row.lines = [{ label: "费用", amountMinor: 100 }];
  const fresh = await confirm(first.token);
  expect(fresh.token).not.toBe(first.token);
  expect(receipts.save).not.toHaveBeenCalled();
  const saved = await confirm(fresh.token);
  expect(saved.snapshotId).toBe("saved");
  receipts.find.mockReturnValue({ id: "saved", document: saved.document });
  expect((await confirm(fresh.token)).snapshotId).toBe("saved");
  expect(receipts.save).toHaveBeenCalledTimes(1);
  row.revokedAt = new Date();
  await expect(confirm(fresh.token)).rejects.toThrow("撤销");
  expect((await service.run(auth, { action: "status", receiptId: "cash" })).revoked).toBe(true);
  expect(access.assertPermission).toHaveBeenCalledWith(auth, "rental_bills:read");
  expect(access.assertPermission).toHaveBeenCalledWith(auth, "rental_receipts:print");
});
it("拒绝跨房产设计样例与停用模板", async () => {
  const { service, templates } = fixture();
  await expect(
    service.run(auth, { receiptId: "cash", action: "sample", propertyId: "wrong" }),
  ).rejects.toThrow();
  templates.length = 0;
  await expect(service.run(auth, { ...input, action: "preview" })).rejects.toThrow("不可用");
});
