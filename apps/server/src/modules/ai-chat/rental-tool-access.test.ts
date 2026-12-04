import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import {
  contactFieldsForRequest,
  createRentalToolRegistry,
  defineRentalTool,
  explicitContactFields,
  isAuthorizedContactTarget,
  isExplicitContactFollowUp,
  type RentalToolContext,
  resolvePendingContactCandidate,
} from "./rental-tool-access.js";

const organizationAuth = (permissions: SessionAuthContext["permissions"]): SessionAuthContext => ({
  accessScope: "organization",
  userId: "user-1",
  sessionId: "session-1",
  organizationId: "organization-1",
  isSuperAdmin: false,
  permissions,
});

const context = (
  userMessage: string,
  permissions: SessionAuthContext["permissions"] = ["rental_contracts:read"],
  space: RentalToolContext["chatSpace"] = "organization",
): RentalToolContext => ({
  authContext: organizationAuth(permissions),
  chatSpace: space,
  userMessage,
});

describe("rental tool access", () => {
  it("recognizes requested contact fields from the original user wording", () => {
    expect(explicitContactFields("请查合同 R-2026-18 中承租人王小明的电话和邮箱。")).toEqual([
      "phone",
      "email",
    ]);
    expect(
      explicitContactFields("请查合同 R-2026-18 中承租人王小明的联系方式，不要电话。"),
    ).toEqual(["email"]);
    expect(
      explicitContactFields("请查合同 R-2026-18，不要提供承租人王小明的电话，只问到期日。"),
    ).toEqual([]);
    expect(explicitContactFields("302 租给了谁？怎么联系？")).toEqual(["phone", "email"]);
    expect(explicitContactFields("怎么联系这位承租人")).toEqual(["phone", "email"]);
  });

  it("does not infer contact intent from a name or a negated request", () => {
    expect(explicitContactFields("查一下联系方式公寓还有几间空房。")).toEqual([]);
    expect(explicitContactFields("不要电话，只问合同什么时候到期。")).toEqual([]);
  });

  it("accepts pronoun follow-ups only when they match a server-provided candidate", () => {
    const pending = {
      fields: ["phone", "email"] as const,
      candidates: [
        { contractNumber: "R-2026-18", tenantName: "王小明" },
        { contractNumber: "R-2026-19", tenantName: "赵小雨" },
      ],
    };
    const selected = context("第一个的电话呢");
    selected.pendingContactAuthorization = pending;

    expect(explicitContactFields("他的电话呢")).toEqual([]);
    expect(contactFieldsForRequest(selected)).toEqual(["phone"]);
    expect(resolvePendingContactCandidate(selected)).toEqual(pending.candidates[0]);
    expect(contactFieldsForRequest({ ...selected, userMessage: "第一个" })).toEqual([
      "phone",
      "email",
    ]);
    expect(
      resolvePendingContactCandidate({ ...selected, userMessage: "他的电话呢" }),
    ).toBeUndefined();
    expect(contactFieldsForRequest({ ...selected, userMessage: "不要电话，只问到期日" })).toEqual(
      [],
    );
    for (const userMessage of [
      "第一个，不要电话，只问到期日",
      "第一个，不需要联系方式",
      "第一个的合同什么时候到期",
    ]) {
      const request = { ...selected, userMessage };
      expect(contactFieldsForRequest(request)).toEqual([]);
      expect(request.pendingContactAuthorization).toBeUndefined();
    }
  });

  it("allows a newly explicit phone follow-up for the unique prior contract candidate", () => {
    const target = { contractNumber: "R-2026-18", tenantName: "王小明" };
    const request = context("他的电话呢");
    request.pendingContactAuthorization = { fields: [], candidates: [target] };

    expect(isExplicitContactFollowUp(request.userMessage)).toBe(true);
    expect(contactFieldsForRequest(request)).toEqual(["phone"]);
    expect(isAuthorizedContactTarget(request, target)).toBe(true);
    expect(isExplicitContactFollowUp("不要电话，只问到期日")).toBe(false);
  });

  it("does not let model arguments change the candidate selected by the user", () => {
    const request = context("第一个的电话呢");
    request.pendingContactAuthorization = {
      fields: [],
      candidates: [
        { contractNumber: "R-2026-18", tenantName: "王小明" },
        { contractNumber: "R-2026-19", tenantName: "赵小雨" },
      ],
    };

    expect(
      isAuthorizedContactTarget(request, {
        contractNumber: "R-2026-19",
        tenantName: "赵小雨",
      }),
    ).toBe(false);
    expect(
      isAuthorizedContactTarget(request, {
        contractNumber: "R-2026-18",
        tenantName: "王小明",
      }),
    ).toBe(true);
  });

  it("does not match longer contract numbers or partial tenant names", () => {
    const target = { contractNumber: "R-2026-18", tenantName: "王小明" };
    expect(
      isAuthorizedContactTarget(context("请查合同 R-2026-180 中承租人王小明的电话"), target),
    ).toBe(false);
    expect(
      isAuthorizedContactTarget(context("请查合同 R-2026-18 中承租人王小明娜的电话"), target),
    ).toBe(false);
    expect(
      isAuthorizedContactTarget(context("请查合同 R-2026-18 中承租人王小明的电话"), target),
    ).toBe(true);
  });

  it("hides contact tools without an explicit request and ignores model-supplied intent", async () => {
    const execute = vi.fn(async () => ({
      status: "found",
      contacts: [{ type: "phone", value: "13800000000" }],
    }));
    const contactTool = defineRentalTool({
      name: "get_contract_contacts",
      description: "读取已指定承租人的联系方式。",
      inputSchema: z.strictObject({ contractNumber: z.string(), tenantName: z.string() }),
      requiredPermissions: ["rental_contracts:read"],
      requiresExplicitContactRequest: true,
      execute,
    });
    const registry = createRentalToolRegistry([contactTool]);

    expect(registry.listAvailable(context("查询合同 R-2026-18 的到期日"))).toEqual([]);
    await expect(
      registry.execute(context("查询合同 R-2026-18 的到期日"), "get_contract_contacts", {
        contractNumber: "R-2026-18",
        tenantName: "王小明",
        explicitContactRequest: true,
      }),
    ).rejects.toThrow();
    expect(execute).not.toHaveBeenCalled();
  });

  it("marks a reply sensitive only when it actually returns a phone or email", async () => {
    const tool = defineRentalTool({
      name: "get_contract_contacts",
      description: "读取已指定承租人的联系方式。",
      inputSchema: z.strictObject({ contractNumber: z.string(), tenantName: z.string() }),
      requiredPermissions: ["rental_contracts:read"],
      requiresExplicitContactRequest: true,
      execute: async (_context, _input) => ({
        status: "found",
        contacts: [{ type: "phone", value: "13800000000" }],
      }),
    });
    const noContactTool = defineRentalTool({
      name: "get_contract_contacts_empty",
      description: "读取已指定承租人的联系方式。",
      inputSchema: z.strictObject({ contractNumber: z.string(), tenantName: z.string() }),
      requiredPermissions: ["rental_contracts:read"],
      requiresExplicitContactRequest: true,
      execute: async (_context, _input) => ({ status: "not_available" }),
    });
    const registry = createRentalToolRegistry([tool, noContactTool]);
    const contactRequest = context("怎么联系这位承租人");

    await expect(
      registry.execute(contactRequest, "get_contract_contacts", {
        contractNumber: "R-2026-18",
        tenantName: "王小明",
      }),
    ).resolves.toMatchObject({ access: { containsContact: true } });
    await expect(
      registry.execute(contactRequest, "get_contract_contacts_empty", {
        contractNumber: "R-2026-18",
        tenantName: "王小明",
      }),
    ).resolves.toMatchObject({ access: { containsContact: false } });
  });

  it("strictly parses arguments and records the required reply access", async () => {
    const tool = defineRentalTool({
      name: "get_contract",
      description: "读取合同详情。",
      inputSchema: z.strictObject({ contractNumber: z.string().min(1) }),
      requiredPermissions: ["rental_contracts:read"],
      execute: async (_context, input) => ({ contractNumber: input.contractNumber }),
    });
    const registry = createRentalToolRegistry([tool]);

    await expect(
      registry.execute(context("查合同 R-2026-18", ["rental_contracts:read"]), "get_contract", {
        contractNumber: "R-2026-18",
        organizationId: "other-organization",
      }),
    ).rejects.toThrow();

    await expect(
      registry.execute(context("查合同 R-2026-18"), "get_contract", {
        contractNumber: "R-2026-18",
      }),
    ).resolves.toEqual({
      content: { contractNumber: "R-2026-18" },
      access: { requiredPermissions: ["rental_contracts:read"], containsContact: false },
    });
  });

  it("checks every required permission before execution and restricts tools to organization chats", async () => {
    const execute = vi.fn(async () => "read");
    const tool = defineRentalTool({
      name: "preview",
      description: "权限门控测试。",
      inputSchema: z.strictObject({}),
      requiredPermissions: ["rental_contracts:read", "rental_bills:read"],
      execute,
    });
    const registry = createRentalToolRegistry([tool]);

    expect(registry.listAvailable(context("查询", ["rental_contracts:read"]))).toEqual([]);
    expect(registry.listAvailable(context("查询", ["rental_contracts:read"], "personal"))).toEqual(
      [],
    );
    await expect(
      registry.execute(context("查询", ["rental_contracts:read"]), "preview", {}),
    ).rejects.toThrow();
    expect(execute).not.toHaveBeenCalled();
  });
});
