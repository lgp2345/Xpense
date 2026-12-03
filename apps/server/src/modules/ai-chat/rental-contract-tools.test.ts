import { Reflector } from "@nestjs/core";
import { describe, expect, it, vi } from "vitest";

import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { REQUIRE_PERMISSION_KEY } from "../iam/decorators/require-permission.decorator.js";
import type { ContractReferenceService } from "../rental/contract-reference.service.js";
import { ContractsController } from "../rental/contracts.controller.js";
import type { ContractsService } from "../rental/contracts.service.js";
import type { SpacesService } from "../rental/spaces.service.js";
import { resolveAvailabilityDateRange } from "./rental-availability-date.js";
import { createRentalContractTools } from "./rental-contract-tools.js";
import { createRentalPropertyTools } from "./rental-property-tools.js";
import { createRentalToolRegistry, type RentalToolContext } from "./rental-tool-access.js";

const contractId = "00000000-0000-4000-8000-000000000001";
const propertyId = "00000000-0000-4000-8000-000000000002";
const spaceId = "00000000-0000-4000-8000-000000000003";
const baseMessage = "请查合同 R-2026-18 中承租人王小明的电话。";
const auth: SessionAuthContext = {
  accessScope: "organization",
  userId: "user-1",
  sessionId: "session-1",
  organizationId: "organization-1",
  isSuperAdmin: false,
  permissions: ["rental_contracts:read"],
};
const context = (userMessage = baseMessage): RentalToolContext => ({
  authContext: auth,
  chatSpace: "organization",
  userMessage,
});

const contractSummary = {
  id: contractId,
  propertyId,
  propertyName: "晴川公寓",
  contractNumber: "R-2026-18",
  externalContractNumber: null,
  lifecycleStatus: "confirmed",
  displayStatus: "active",
  startDate: "2026-01-01T00:00:00",
  endDate: "2026-12-31T23:59:59",
  actualEndDate: "2026-12-31T23:59:59",
  rentAmountMinor: 650000,
  tenantNames: ["王小明"],
  spaceNames: ["302"],
  updatedAt: "2026-11-01T00:00:00.000Z",
};

describe("rental contract tools", () => {
  it("lists contract summaries without amounts or contact fields", async () => {
    const contracts = {
      list: vi
        .fn()
        .mockResolvedValue({ items: [contractSummary], total: 1, page: 1, pageSize: 10 }),
    } as unknown as Pick<ContractsService, "list">;
    const registry = createRentalToolRegistry(
      createRentalContractTools({
        contracts: contracts as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
        reference: {} as ContractReferenceService,
      }),
    );

    const result = await registry.execute(context("查询王小明的合同"), "list_contracts", {
      keyword: "王小明",
      propertyId,
      spaceId,
    });

    expect(contracts.list).toHaveBeenCalledWith(auth, {
      keyword: "王小明",
      propertyId,
      spaceId,
      page: 1,
      pageSize: 10,
    });
    expect(result.content).toEqual({
      items: [
        {
          id: contractId,
          propertyName: "晴川公寓",
          contractNumber: "R-2026-18",
          externalContractNumber: null,
          lifecycleStatus: "confirmed",
          displayStatus: "active",
          startDate: "2026-01-01T00:00:00",
          endDate: "2026-12-31T23:59:59",
          actualEndDate: "2026-12-31T23:59:59",
          tenantNames: ["王小明"],
          spaceNames: ["302"],
        },
      ],
      total: 1,
      page: 1,
      pageSize: 10,
    });
  });

  it("resolves a supplied contract number exactly before reading an allow-listed detail", async () => {
    const contracts = {
      list: vi
        .fn()
        .mockResolvedValue({ items: [contractSummary], total: 1, page: 1, pageSize: 100 }),
      detail: vi.fn().mockResolvedValue({
        ...contractSummary,
        note: "不要传给模型",
        parties: [
          {
            tenantId: "tenant-1",
            name: "王小明",
            phone: "13800000000",
            email: "wang@example.com",
            maskedDocumentNumber: "***1234",
          },
        ],
        spaces: [{ spaceId, spaceName: "302", spaceCode: "A-302", spacePath: [] }],
        depositTerms: [],
      }),
    } as unknown as Pick<ContractsService, "list" | "detail">;
    const registry = createRentalToolRegistry(
      createRentalContractTools({
        contracts: contracts as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
        reference: {} as ContractReferenceService,
      }),
    );

    const result = await registry.execute(context("查合同 R-2026-18 到期日"), "get_contract", {
      contractNumber: "R-2026-18",
    });

    expect(contracts.list).toHaveBeenCalledWith(auth, {
      keyword: "R-2026-18",
      page: 1,
      pageSize: 100,
    });
    expect(contracts.detail).toHaveBeenCalledWith(auth, { id: contractId });
    expect(result.content).toMatchObject({
      id: contractId,
      contractNumber: "R-2026-18",
      endDate: "2026-12-31T23:59:59",
      tenantNames: ["王小明"],
      spaces: [{ spaceName: "302", spaceCode: "A-302", spacePath: [] }],
    });
    expect(JSON.stringify(result.content)).not.toContain("13800000000");
    expect(JSON.stringify(result.content)).not.toContain("wang@example.com");
    expect(JSON.stringify(result.content)).not.toContain("1234");
    expect(JSON.stringify(result.content)).not.toContain("不要传给模型");
  });

  it("does not read contract contacts without the explicit original request and exact tenant", async () => {
    const contracts = {
      list: vi.fn(),
      detail: vi.fn(),
    } as unknown as Pick<ContractsService, "list" | "detail">;
    const registry = createRentalToolRegistry(
      createRentalContractTools({
        contracts: contracts as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
        reference: {} as ContractReferenceService,
      }),
    );
    const ordinaryRequest = context("查合同 R-2026-18 的到期日");

    expect(registry.listAvailable(ordinaryRequest).map(({ name }) => name)).not.toContain(
      "get_contract_contacts",
    );
    await expect(
      registry.execute(ordinaryRequest, "get_contract_contacts", {
        contractNumber: "R-2026-18",
        tenantName: "王小明",
      }),
    ).rejects.toThrow();
    await expect(
      registry.execute(context(), "get_contract_contacts", {
        contractNumber: "R-2026-18",
        tenantName: "张三",
      }),
    ).resolves.toMatchObject({
      content: { status: "needs_clarification" },
    });
    expect(contracts.list).not.toHaveBeenCalled();
    expect(contracts.detail).not.toHaveBeenCalled();
  });

  it("returns only the requested contact field for one exact contract and tenant", async () => {
    const contracts = {
      list: vi
        .fn()
        .mockResolvedValue({ items: [contractSummary], total: 1, page: 1, pageSize: 100 }),
      detail: vi.fn().mockResolvedValue({
        ...contractSummary,
        parties: [
          {
            tenantId: "tenant-1",
            name: "王小明",
            phone: "13800000000",
            email: "wang@example.com",
            primaryContactName: "王小明",
            primaryContactPhone: "13800000000",
            maskedDocumentNumber: "***1234",
          },
        ],
      }),
    } as unknown as Pick<ContractsService, "list" | "detail">;
    const registry = createRentalToolRegistry(
      createRentalContractTools({
        contracts: contracts as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
        reference: {} as ContractReferenceService,
      }),
    );

    const result = await registry.execute(context(), "get_contract_contacts", {
      contractNumber: "R-2026-18",
      tenantName: "王小明",
    });

    expect(result.content).toEqual({
      status: "found",
      contractNumber: "R-2026-18",
      tenantName: "王小明",
      contacts: [{ type: "phone", value: "13800000000" }],
    });
    expect(result.access).toEqual({
      requiredPermissions: ["rental_contracts:read"],
      containsContact: true,
    });
    expect(JSON.stringify(result.content)).not.toContain("wang@example.com");
    expect(JSON.stringify(result.content)).not.toContain("1234");
  });

  it("carries an explicit request through a selected server-side contact candidate", async () => {
    const contracts = {
      list: vi
        .fn()
        .mockResolvedValue({ items: [contractSummary], total: 1, page: 1, pageSize: 100 }),
      detail: vi.fn().mockResolvedValue({
        ...contractSummary,
        parties: [
          { tenantId: "tenant-1", name: "王小明", phone: "13800000000", email: "wang@example.com" },
        ],
      }),
    } as unknown as Pick<ContractsService, "list" | "detail">;
    const registry = createRentalToolRegistry(
      createRentalContractTools({
        contracts: contracts as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
        reference: {} as ContractReferenceService,
      }),
    );
    const followUp: RentalToolContext = {
      ...context("他的电话呢"),
      pendingContactAuthorization: {
        fields: ["phone", "email"],
        candidates: [{ contractNumber: "R-2026-18", tenantName: "王小明" }],
      },
    };

    await expect(
      registry.execute(followUp, "get_contract_contacts", {
        contractNumber: "R-2026-18",
        tenantName: "王小明",
      }),
    ).resolves.toMatchObject({ content: { contacts: [{ type: "phone", value: "13800000000" }] } });
    await expect(
      registry.execute({ ...followUp, userMessage: "好的，谢谢" }, "get_contract_contacts", {
        contractNumber: "R-2026-18",
        tenantName: "王小明",
      }),
    ).rejects.toThrow();
    expect(contracts.detail).toHaveBeenCalledOnce();
  });

  it("withholds contacts when a named tenant has multiple effective records", async () => {
    const contracts = {
      list: vi
        .fn()
        .mockResolvedValue({ items: [contractSummary], total: 1, page: 1, pageSize: 100 }),
      detail: vi.fn().mockResolvedValue({
        ...contractSummary,
        parties: [
          {
            tenantId: "tenant-1",
            name: "王小明",
            validFrom: "2026-01-01",
            validTo: "2026-06-30",
            phone: "13800000000",
            email: null,
          },
          {
            tenantId: "tenant-2",
            name: "王小明",
            validFrom: "2026-07-01",
            validTo: null,
            phone: "13900000000",
            email: null,
          },
        ],
      }),
    } as unknown as Pick<ContractsService, "list" | "detail">;
    const registry = createRentalToolRegistry(
      createRentalContractTools({
        contracts: contracts as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
        reference: {} as ContractReferenceService,
      }),
    );

    const result = await registry.execute(context(), "get_contract_contacts", {
      contractNumber: "R-2026-18",
      tenantName: "王小明",
    });

    expect(result.content).toEqual({
      status: "needs_clarification",
      tenantName: "王小明",
      candidates: [
        { validFrom: "2026-01-01", validTo: "2026-06-30" },
        { validFrom: "2026-07-01", validTo: null },
      ],
    });
    expect(JSON.stringify(result.content)).not.toContain("13800000000");
    expect(JSON.stringify(result.content)).not.toContain("13900000000");
  });

  it("resolves relative availability dates from the organization calendar", async () => {
    const contracts = {
      checkAvailability: vi.fn().mockResolvedValue({ available: true, conflicts: [] }),
    } as unknown as Pick<ContractsService, "checkAvailability">;
    const reference = {
      organizationToday: vi.fn().mockResolvedValue("2027-01-01"),
    } as unknown as Pick<ContractReferenceService, "organizationToday">;
    const registry = createRentalToolRegistry(
      createRentalContractTools({
        contracts: contracts as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
        reference: reference as ContractReferenceService,
      }),
    );

    const result = await registry.execute(
      context("晴川公寓302下个月能租吗？"),
      "check_availability",
      { propertyId, spaceId },
    );

    expect(reference.organizationToday).toHaveBeenCalledWith("organization-1");
    expect(contracts.checkAvailability).toHaveBeenCalledWith(auth, {
      propertyId,
      spaceIds: [spaceId],
      startDate: "2027-02-01T00:00:00",
      endDate: "2027-02-28T23:59:59",
    });
    expect(result.content).toEqual({
      startDate: "2027-02-01",
      endDate: "2027-02-28",
      available: true,
      conflicts: [],
    });
  });

  it("validates explicit date ranges and rejects partial dates before checking availability", async () => {
    const contracts = {
      checkAvailability: vi.fn().mockResolvedValue({ available: true, conflicts: [] }),
    } as unknown as Pick<ContractsService, "checkAvailability">;
    const reference = {
      organizationToday: vi.fn().mockResolvedValue("2026-12-31"),
    } as unknown as Pick<ContractReferenceService, "organizationToday">;
    const registry = createRentalToolRegistry(
      createRentalContractTools({
        contracts: contracts as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
        reference: reference as ContractReferenceService,
      }),
    );

    await expect(
      registry.execute(context("第一个房间在这段期间可租吗？"), "check_availability", {
        propertyId,
        spaceId,
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      }),
    ).resolves.toMatchObject({
      content: {
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      },
    });
    await expect(
      registry.execute(context("下个月有空房吗？"), "check_availability", {
        propertyId,
        spaceId,
        startDate: "2026-12-01",
      }),
    ).resolves.toMatchObject({ content: { status: "needs_clarification" } });
    expect(contracts.checkAvailability).toHaveBeenCalledOnce();
  });

  it("checks only the room selected from server-side candidates across turns", async () => {
    const contracts = {
      checkAvailability: vi.fn().mockResolvedValue({ available: true, conflicts: [] }),
    } as unknown as Pick<ContractsService, "checkAvailability">;
    const reference = {} as Pick<ContractReferenceService, "organizationToday">;
    const registry = createRentalToolRegistry(
      createRentalContractTools({
        contracts: contracts as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
        reference: reference as ContractReferenceService,
      }),
    );
    const selectedContext: RentalToolContext = {
      ...context("选第一个，2026-12-01 到 2026-12-31 可租吗"),
      pendingSpaceCandidates: [
        { propertyId, spaceId, path: ["晴川公寓", "302"] },
        {
          propertyId,
          spaceId: "00000000-0000-4000-8000-000000000004",
          path: ["晴川公寓", "A座", "302"],
        },
      ],
    };

    await registry.execute(selectedContext, "check_availability", {
      propertyId,
      spaceId,
      startDate: "2026-12-01",
      endDate: "2026-12-31",
    });
    const ambiguous = await registry.execute(
      { ...selectedContext, userMessage: "2026-12-01 到 2026-12-31 可租吗" },
      "check_availability",
      {
        propertyId,
        spaceId,
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      },
    );

    expect(ambiguous.content).toMatchObject({ status: "needs_clarification" });
    expect(contracts.checkAvailability).toHaveBeenCalledOnce();
  });

  it("does not inspect availability for an ambiguous same-named search result", async () => {
    const spaces = {
      search: vi.fn().mockResolvedValue({
        items: [
          {
            id: spaceId,
            propertyId,
            name: "302",
            path: [
              { id: propertyId, name: "A栋" },
              { id: spaceId, name: "302" },
            ],
          },
          {
            id: "00000000-0000-4000-8000-000000000004",
            propertyId,
            name: "302",
            path: [
              { id: propertyId, name: "B栋" },
              { id: "00000000-0000-4000-8000-000000000004", name: "302" },
            ],
          },
        ],
        total: 2,
        page: 1,
        pageSize: 10,
      }),
    } as unknown as Pick<SpacesService, "search">;
    const contracts = {
      checkAvailability: vi.fn().mockResolvedValue({ available: true, conflicts: [] }),
    } as unknown as Pick<ContractsService, "checkAvailability">;
    const reference = {
      organizationToday: vi.fn().mockResolvedValue("2026-12-01"),
    } as unknown as Pick<ContractReferenceService, "organizationToday">;
    const registry = createRentalToolRegistry([
      ...createRentalPropertyTools({
        properties: {} as never,
        spaces,
      }),
      ...createRentalContractTools({
        contracts: contracts as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
        reference: reference as ContractReferenceService,
      }),
    ]);
    const currentContext: RentalToolContext = {
      ...context("302 下个月能租吗？"),
      authContext: { ...auth, permissions: ["rental_contracts:read", "rental_spaces:read"] },
    };

    await registry.execute(currentContext, "search_spaces", { propertyId, keyword: "302" });
    const result = await registry.execute(currentContext, "check_availability", {
      propertyId,
      spaceId,
    });

    expect(result.content).toMatchObject({ status: "needs_clarification" });
    expect(contracts.checkAvailability).not.toHaveBeenCalled();
  });

  it("exposes JSON-convertible tool schemas", () => {
    const tools = createRentalContractTools({
      contracts: {} as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
      reference: {} as ContractReferenceService,
    });

    for (const tool of tools) {
      expect(tool.inputSchema.toJSONSchema()).toMatchObject({ type: "object" });
    }
  });

  it("asks for clarification when both this month and next month are mentioned", () => {
    expect(resolveAvailabilityDateRange("本月和下个月可租吗？", "2026-12-31")).toBeUndefined();
  });

  it("declares the same read permissions as the controller operations", () => {
    const tools = createRentalContractTools({
      contracts: {} as Pick<ContractsService, "list" | "detail" | "checkAvailability">,
      reference: {} as ContractReferenceService,
    });
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    const reflector = new Reflector();
    const permission = (handler: (...args: never[]) => unknown): string[] => {
      const value = reflector.get(REQUIRE_PERMISSION_KEY, handler);
      return Array.isArray(value) ? value : [value];
    };

    expect(byName.get("list_contracts")?.requiredPermissions).toEqual(
      permission(ContractsController.prototype.list),
    );
    expect(byName.get("get_contract")?.requiredPermissions).toEqual(
      permission(ContractsController.prototype.detail),
    );
    expect(byName.get("get_contract_contacts")?.requiredPermissions).toEqual(
      permission(ContractsController.prototype.detail),
    );
    expect(byName.get("check_availability")?.requiredPermissions).toEqual(
      permission(ContractsController.prototype.checkAvailability),
    );
  });
});
