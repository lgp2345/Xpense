import { randomUUID } from "node:crypto";
import { basicLayout } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { testIds } from "../../test/auth-test-helpers.js";
import { createRentalFinanceHttpHarness } from "../../test/rental-finance-http-harness.js";
import { PrintRepository } from "./print.repository.js";
import { ReceiptsRepository } from "./receipts.repository.js";

it("收款单 HTTP 校验身份、范围、出单权限和确认重试", async () => {
  const h = await createRentalFinanceHttpHarness();
  try {
    const role = h.state.roles.get(testIds.ownerRole);
    if (!role) throw new Error("缺少测试角色");
    role.permissions = ["rental_bills:read", "rental_properties:read"];
    const receiptId = randomUUID(),
      templateId = randomUUID();
    const payload = { action: "preview", receiptId, templateId };
    const path = "/print/receipts";
    expect((await h.request(path, payload, {})).statusCode).toBe(401);
    expect((await h.request(path, { ...payload, organizationId: randomUUID() })).statusCode).toBe(
      400,
    );
    expect((await h.request(path, payload)).statusCode).toBe(403);
    role.permissions.push("rental_receipts:print");
    const repo = h.app.get(PrintRepository);
    Object.assign(repo, {
      lock: vi.fn(),
      property: () => ({ name: "示例房产" }),
      choices: () => [{ id: templateId, creator: "甲", published: 1 }],
      version: () => basicLayout,
    });
    const receipts = h.app.get(ReceiptsRepository);
    let saved: unknown;
    const save = vi.fn((_: unknown, record: { document: unknown }) => {
      saved = { id: randomUUID(), document: record.document };
      return saved;
    });
    Object.assign(receipts, {
      find: () => saved,
      save,
      source: () => ({
        propertyId: randomUUID(),
        contractId: randomUUID(),
        spaces: [],
        lines: [],
        amountMinor: 100,
        dueMinor: 200,
        receiptNumber: "RC-2026-000001",
      }),
    });
    const preview = await h.request(path, payload);
    expect(preview.statusCode).toBe(200);
    const confirm = {
      ...payload,
      action: "confirm",
      token: JSON.parse(preview.payload).data.token,
    };
    const first = await h.request(path, confirm);
    expect(first.statusCode).toBe(200);
    const again = await h.request(path, confirm);
    expect(JSON.parse(again.payload).data.snapshotId).toBe(
      JSON.parse(first.payload).data.snapshotId,
    );
    expect(save).toHaveBeenCalledTimes(1);
    role.permissions = ["rental_bills:read", "rental_properties:read"];
    expect((await h.request(path, { action: "status", receiptId })).statusCode).toBe(200);
    expect((await h.request(path, { action: "reprint", receiptId })).statusCode).toBe(403);
  } finally {
    await h.app.close();
  }
});
