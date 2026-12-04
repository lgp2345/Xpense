import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { createTestApp } from "../../test/create-test-app.js";
import { rentalBillingSource } from "../../test/rental-billing-fixtures.js";
import { AccessService } from "../iam/access.service.js";
import { ContractReferenceService } from "../rental/contract-reference.service.js";
import { ContractsService } from "../rental/contracts.service.js";
import { SpacesService } from "../rental/spaces.service.js";
import { ChatGenerationRepository } from "./chat-generation.repository.js";
import { RentalChatToolsService } from "./rental-chat-tools.service.js";

it("模型和工具每次重新鉴权，撤权或保存依赖失败时中止", async () => {
  const { app } = await createTestApp();
  try {
    const auth: SessionAuthContext = {
      userId: "u",
      sessionId: "s",
      organizationId: "org",
      accessScope: "organization",
      permissions: ["rental_contracts:read"],
      isSuperAdmin: false,
    };
    const resolve = vi
      .spyOn(app.get(AccessService), "resolveSessionContext")
      .mockResolvedValue(auth);
    vi.spyOn(app.get(ContractReferenceService), "organizationToday").mockResolvedValue(
      "2026-12-31",
    );
    const list = vi
      .spyOn(app.get(ContractsService), "list")
      .mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 10 });
    const save = vi
      .spyOn(app.get(ChatGenerationRepository), "recordReplyAccess")
      .mockResolvedValue();
    const options = await app
      .get(RentalChatToolsService)
      .createOptions(
        auth,
        "查询合同",
        "reply",
        { requiredPermissions: [], containsContact: false },
        null,
      );
    const signal = new AbortController().signal;
    expect(options.systemGuidance).toContain("2026-12-31");
    expect((await options.authorizeModelCall(0, signal)).map((t) => t.name)).toContain(
      "list_contracts",
    );
    await options.executeTool("list_contracts", {}, "a", signal);
    expect(save).toHaveBeenCalledWith(
      "reply",
      { requiredPermissions: ["rental_contracts:read"], containsContact: false },
      null,
    );
    save.mockRejectedValueOnce(new Error("保存失败"));
    await expect(options.executeTool("list_contracts", {}, "b", signal)).rejects.toThrow(
      "保存失败",
    );
    resolve.mockResolvedValue({ ...auth, permissions: [] });
    await expect(options.authorizeModelCall(1, signal)).rejects.toThrow();
    await expect(options.executeTool("list_contracts", {}, "c", signal)).rejects.toThrow();
    expect(list).toHaveBeenCalledTimes(2);
  } finally {
    await app.close();
  }
});

it("累积历史与工具权限，组织切换后禁止继续使用旧结果", async () => {
  const { app } = await createTestApp();
  try {
    const auth: SessionAuthContext = {
      userId: "u",
      sessionId: "s",
      organizationId: "org",
      accessScope: "organization",
      permissions: ["rental_contracts:read", "rental_bills:read"],
      isSuperAdmin: false,
    };
    const resolve = vi
      .spyOn(app.get(AccessService), "resolveSessionContext")
      .mockResolvedValue(auth);
    vi.spyOn(app.get(ContractReferenceService), "organizationToday").mockResolvedValue(
      "2026-12-31",
    );
    const list = vi
      .spyOn(app.get(ContractsService), "list")
      .mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 10 });
    const record = vi
      .spyOn(app.get(ChatGenerationRepository), "recordReplyAccess")
      .mockResolvedValue();
    const options = await app
      .get(RentalChatToolsService)
      .createOptions(
        auth,
        "再查合同",
        "reply",
        { requiredPermissions: ["rental_bills:read"], containsContact: false },
        null,
      );
    const signal = new AbortController().signal;
    await options.executeTool("list_contracts", {}, "a", signal);
    expect(record).toHaveBeenCalledWith(
      "reply",
      {
        requiredPermissions: ["rental_bills:read", "rental_contracts:read"],
        containsContact: false,
      },
      null,
    );
    resolve.mockResolvedValue({ ...auth, organizationId: "other" });
    await expect(options.executeTool("list_contracts", {}, "b", signal)).rejects.toThrow();
    await expect(options.authorizeModelCall(1, signal)).rejects.toThrow();
    expect(list).toHaveBeenCalledOnce();
  } finally {
    await app.close();
  }
});

it("先查电话再追问邮箱时重新读取同一承租方，不复用旧值或开放其他字段", async () => {
  const { app } = await createTestApp();
  try {
    const auth: SessionAuthContext = {
      userId: "u",
      sessionId: "s",
      organizationId: "org",
      accessScope: "organization",
      permissions: ["rental_contracts:read"],
      isSuperAdmin: false,
    };
    vi.spyOn(app.get(AccessService), "resolveSessionContext").mockResolvedValue(auth);
    vi.spyOn(app.get(ContractReferenceService), "organizationToday").mockResolvedValue(
      "2026-12-31",
    );
    const { contract } = rentalBillingSource({ tenantNames: ["小林"] });
    contract.parties = contract.parties.map((p) => ({
      ...p,
      name: "小林",
      phone: "测试电话",
      email: "old@example.test",
    }));
    const contracts = app.get(ContractsService);
    vi.spyOn(contracts, "list").mockResolvedValue({
      items: [contract],
      total: 1,
      page: 1,
      pageSize: 100,
    });
    const detail = vi.spyOn(contracts, "detail").mockResolvedValue(contract);
    const record = vi
      .spyOn(app.get(ChatGenerationRepository), "recordReplyAccess")
      .mockResolvedValue();
    const service = app.get(RentalChatToolsService);
    const access = { requiredPermissions: auth.permissions, containsContact: false };
    const signal = new AbortController().signal;
    const target = { contractNumber: contract.contractNumber, tenantName: "小林" };
    const first = await service.createOptions(
      auth,
      `请查合同 ${contract.contractNumber} 中承租人小林的电话`,
      "one",
      access,
      null,
    );
    expect(await first.executeTool("get_contract_contacts", target, "a", signal)).toMatchObject({
      contacts: [{ type: "phone", value: "测试电话" }],
    });
    const selection = record.mock.calls[0]?.[2];
    expect(JSON.stringify(selection)).not.toContain("测试电话");
    contract.parties = contract.parties.map((p) => ({ ...p, email: "new@example.test" }));
    const next = await service.createOptions(auth, "他的邮箱呢", "two", access, selection);
    expect(next.systemGuidance).toContain(contract.contractNumber);
    expect(await next.executeTool("get_contract_contacts", target, "b", signal)).toMatchObject({
      contacts: [{ type: "email", value: "new@example.test" }],
    });
    expect(detail).toHaveBeenCalledTimes(2);
  } finally {
    await app.close();
  }
});

it("重名房间选定后只延续原请求，不能由模型替换房间", async () => {
  const { app } = await createTestApp();
  try {
    const auth: SessionAuthContext = {
      userId: "u",
      sessionId: "s",
      organizationId: "org",
      accessScope: "organization",
      permissions: ["rental_contracts:read", "rental_spaces:read"],
      isSuperAdmin: false,
    };
    vi.spyOn(app.get(AccessService), "resolveSessionContext").mockResolvedValue(auth);
    vi.spyOn(app.get(ContractReferenceService), "organizationToday").mockResolvedValue(
      "2026-12-31",
    );
    const { contract } = rentalBillingSource();
    contract.parties = contract.parties.map((p) => ({
      ...p,
      phone: "测试电话",
      email: "private@example.test",
    }));
    const propertyId = contract.propertyId;
    const ids = [randomUUID(), randomUUID()] as const;
    vi.spyOn(app.get(SpacesService), "search").mockResolvedValue({
      page: 1,
      pageSize: 10,
      total: 2,
      items: ids.map((id, i) => ({
        id,
        propertyId,
        parentId: null,
        name: "302",
        code: null,
        type: "room",
        customTypeName: null,
        isRentable: true,
        isActive: true,
        note: null,
        isEffectivelyActive: true,
        sortOrder: i,
        hasChildren: false,
        leaseStatus: "vacant",
        leaseBlockedReason: null,
        hasUpcomingContract: false,
        path: [
          { id: randomUUID(), name: i ? "乙栋" : "甲栋" },
          { id, name: "302" },
        ],
      })),
    });
    const contracts = app.get(ContractsService);
    const list = vi
      .spyOn(contracts, "list")
      .mockResolvedValue({ items: [contract], total: 1, page: 1, pageSize: 10 });
    vi.spyOn(contracts, "detail").mockResolvedValue(contract);
    const record = vi
      .spyOn(app.get(ChatGenerationRepository), "recordReplyAccess")
      .mockResolvedValue();
    const service = app.get(RentalChatToolsService);
    const signal = new AbortController().signal;
    const first = await service.createOptions(
      auth,
      "请查302租客电话",
      "one",
      { requiredPermissions: [], containsContact: false },
      null,
    );
    await first.executeTool("search_spaces", { propertyId, keyword: "302" }, "a", signal);
    const wrong = { propertyId, spaceId: ids[0] };
    expect(await first.executeTool("list_contracts", wrong, "b", signal)).toMatchObject({
      status: "needs_clarification",
    });
    const saved = record.mock.calls[0];
    if (!saved) throw Error("候选未保存");
    const next = await service.createOptions(auth, "第二个", "two", saved[1], saved[2]);
    expect(next.systemGuidance).toContain(ids[1]);
    expect(await next.executeTool("list_contracts", wrong, "c", signal)).toMatchObject({
      status: "needs_clarification",
    });
    expect(list).not.toHaveBeenCalled();
    await next.executeTool("list_contracts", { propertyId, spaceId: ids[1] }, "d", signal);
    expect((await next.authorizeModelCall(1, signal)).map((t) => t.name)).toContain(
      "get_contract_contacts",
    );
    const result = await next.executeTool(
      "get_contract_contacts",
      { contractNumber: contract.contractNumber, tenantName: "租户" },
      "e",
      signal,
    );
    expect(result).toMatchObject({ contacts: [{ type: "phone", value: "测试电话" }] });
    expect(JSON.stringify(result)).not.toContain("private@example.test");
  } finally {
    await app.close();
  }
});
