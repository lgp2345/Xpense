import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { createTestApp } from "../../test/create-test-app.js";
import { AccessService } from "../iam/access.service.js";
import { PersonalEntriesService } from "../personal-bookkeeping/personal-entries.service.js";
import { ContractReferenceService } from "../rental/contract-reference.service.js";
import { RentalCashService } from "../rental/rental-cash.service.js";
import { TenantsService } from "../rental/tenants.service.js";
import { ChatGenerationRepository } from "./chat-generation.repository.js";
import { ChatSnapshotRepository } from "./chat-snapshot.repository.js";
import { scopeNotice } from "./chat-tool-scope.js";
import { RentalChatToolsService } from "./rental-chat-tools.service.js";

const inherited = { requiredPermissions: [], containsContact: false };
it("口径不明先澄清", () => expect(scopeNotice("上个月收了多少？")).toContain("净额"));
it("本人退款与组织租客分开，查询前重鉴权，拒绝模型传入用户，租客不含联系方式证件", async () => {
  const { app } = await createTestApp();
  try {
    vi.spyOn(app.get(ChatSnapshotRepository), "save").mockResolvedValue(randomUUID());
    const auth: SessionAuthContext = {
      accessScope: "organization",
      userId: randomUUID(),
      sessionId: randomUUID(),
      organizationId: randomUUID(),
      permissions: ["rental_tenants:read"],
      isSuperAdmin: false,
    };
    const refresh = vi
      .spyOn(app.get(AccessService), "resolveSessionContext")
      .mockResolvedValue(auth);
    vi.spyOn(app.get(ContractReferenceService), "organizationToday").mockResolvedValue(
      "2026-12-13",
    );
    vi.spyOn(app.get(ChatGenerationRepository), "recordReplyAccess").mockResolvedValue();
    const tenants = vi.spyOn(app.get(TenantsService), "list").mockResolvedValue({
      items: ["a", "b"].map((id) => ({
        id,
        name: "同名",
        phone: "隐藏",
        maskedDocumentNumber: "隐藏",
      })),
      total: 2,
      page: 1,
      pageSize: 20,
    } as never);
    const entries = vi
      .spyOn(app.get(PersonalEntriesService), "list")
      .mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
    const bind = vi.fn().mockResolvedValue(undefined);
    const service = app.get(RentalChatToolsService);
    const options = await service.createOptions(
      auth,
      "查本人退款和租客",
      "reply",
      inherited,
      null,
      bind,
      true,
    );
    const signal = new AbortController().signal;
    const tools = await options.authorizeModelCall(0, signal);
    expect(tools.map((t) => t.name)).toContain("list_personal_entries");
    expect(tools.map((t) => t.name)).not.toContain("list_bill_cash");
    for (const t of tools) expect(() => t.inputSchema.toJSONSchema({ io: "input" })).not.toThrow();
    await options.executeTool("list_personal_entries", { userId: "other" }, "a", signal);
    expect(entries).not.toHaveBeenCalled();
    await options.executeTool("list_personal_entries", { kind: "refund" }, "b", signal);
    expect(entries).toHaveBeenCalledWith(auth, expect.objectContaining({ kind: "refund" }));
    expect(bind).not.toHaveBeenCalled();
    const result = await options.executeTool("list_tenants", {}, "c", signal);
    expect(result).toMatchObject({ total: 2 });
    expect(JSON.stringify(result)).not.toContain("隐藏");
    expect(bind).toHaveBeenCalledOnce();
    refresh.mockResolvedValue({ ...auth, permissions: [] });
    await expect(options.executeTool("list_tenants", {}, "d", signal)).rejects.toThrow();
    expect(tenants).toHaveBeenCalledOnce();
    const personal = {
      ...auth,
      accessScope: "platform",
      organizationId: null,
      permissions: [],
    } as const;
    const noOrg: SessionAuthContext = { ...personal, permissions: [] };
    refresh.mockResolvedValue(noOrg);
    const only = await service.createOptions(
      noOrg,
      "个人账本",
      "reply",
      inherited,
      null,
      undefined,
      true,
    );
    expect((await only.authorizeModelCall(0, signal)).map((t) => t.name).sort()).toEqual([
      "list_personal_entries",
      "personal_monthly",
    ]);
  } finally {
    await app.close();
  }
});

it("账单读取权限只能查询账单流水，隐藏撤销原因和操作人", async () => {
  const { app } = await createTestApp();
  try {
    vi.spyOn(app.get(ChatSnapshotRepository), "save").mockResolvedValue(randomUUID());
    const auth: SessionAuthContext = {
      userId: randomUUID(),
      sessionId: randomUUID(),
      accessScope: "organization",
      organizationId: randomUUID(),
      permissions: ["rental_bills:read"],
      isSuperAdmin: false,
    };
    vi.spyOn(app.get(AccessService), "resolveSessionContext").mockResolvedValue(auth);
    vi.spyOn(app.get(ContractReferenceService), "organizationToday").mockResolvedValue(
      "2026-12-13",
    );
    const save = vi
      .spyOn(app.get(ChatGenerationRepository), "recordReplyAccess")
      .mockResolvedValue();
    const list = vi.spyOn(app.get(RentalCashService), "list").mockResolvedValue({
      total: 1,
      page: 1,
      pageSize: 20,
      items: [
        {
          id: "a",
          kind: "receipt",
          amountMinor: 123,
          revokedAt: "2026-12-01",
          revokeReason: "隐藏",
          createdByUserId: "隐藏",
        },
      ],
    } as never);
    const options = await app
      .get(RentalChatToolsService)
      .createOptions(auth, "账单流水", "reply", inherited, null, undefined, true);
    const signal = new AbortController().signal;
    const billId = randomUUID();
    const names = (await options.authorizeModelCall(0, signal)).map((t) => t.name);
    expect(scopeNotice("每月自动生成账单")).toContain("未执行");
    expect(names.join(" ")).not.toMatch(/schedule|import|export|voice|knowledge/);
    expect(names).toContain("list_bill_cash");
    expect(names).not.toContain("list_settlement_cash");
    const result = await options.executeTool("list_bill_cash", { billId }, "call", signal);
    expect(list).toHaveBeenCalledWith(
      auth,
      expect.objectContaining({ target: { kind: "bill", billId } }),
    );
    expect(result).toMatchObject({
      source: "rental",
      items: [{ revoked: true, amountMinor: 123 }],
    });
    expect(JSON.stringify(result)).not.toContain("隐藏");
    expect(save).toHaveBeenCalledWith(
      "reply",
      expect.objectContaining({ requiredPermissions: ["rental_bills:read"] }),
      null,
    );
  } finally {
    await app.close();
  }
});
