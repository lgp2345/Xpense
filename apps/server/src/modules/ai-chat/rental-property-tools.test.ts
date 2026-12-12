import { Reflector } from "@nestjs/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { REQUIRE_PERMISSION_KEY } from "../iam/decorators/require-permission.decorator.js";
import { PropertiesController } from "../rental/properties.controller.js";
import type { PropertiesService } from "../rental/properties.service.js";
import { SpacesController } from "../rental/spaces.controller.js";
import type { SpacesService } from "../rental/spaces.service.js";
import { createAvailableSpacesTool, createRentalPropertyTools } from "./rental-property-tools.js";
import { createRentalToolRegistry, type RentalToolContext } from "./rental-tool-access.js";

const propertyId = "00000000-0000-4000-8000-000000000001";
const spaceId = "00000000-0000-4000-8000-000000000002";
const auth: SessionAuthContext = {
  accessScope: "organization",
  userId: "user-1",
  sessionId: "session-1",
  organizationId: "organization-1",
  isSuperAdmin: false,
  permissions: ["rental_properties:read", "rental_spaces:read"],
};
const context: RentalToolContext = {
  authContext: auth,
  chatSpace: "organization",
  userMessage: "查询房产和房间",
};

describe("rental property tools", () => {
  it("lists properties through the organization-scoped service and projects allowed fields", async () => {
    const properties = {
      list: vi.fn().mockResolvedValue({
        items: [
          {
            id: propertyId,
            name: "晴川公寓",
            type: "apartment_building",
            customTypeName: null,
            countryCode: "CN",
            province: "浙江省",
            city: "杭州市",
            district: "西湖区",
            addressLine: "文三路 1 号",
            isActive: true,
            spaceCount: 12,
            rentableSpaceCount: 10,
            updatedAt: "2026-12-01T08:00:00.000Z",
            note: "内部备注不得传给模型",
          },
        ],
        total: 1,
        page: 1,
        pageSize: 10,
      }),
      detail: vi.fn(),
    } as unknown as Pick<PropertiesService, "list" | "detail">;
    const spaces = {} as Pick<SpacesService, "search">;
    const registry = createRentalToolRegistry(createRentalPropertyTools({ properties, spaces }));

    const result = await registry.execute(context, "list_properties", { keyword: "晴川" });

    expect(properties.list).toHaveBeenCalledWith(auth, {
      keyword: "晴川",
      page: 1,
      pageSize: 10,
    });
    expect(result.content).toEqual({
      items: [
        {
          id: propertyId,
          name: "晴川公寓",
          type: "apartment_building",
          customTypeName: null,
          province: "浙江省",
          city: "杭州市",
          district: "西湖区",
          addressLine: "文三路 1 号",
          isActive: true,
          spaceCount: 12,
          rentableSpaceCount: 10,
        },
      ],
      total: 1,
      page: 1,
      pageSize: 10,
    });
    expect(result.access).toEqual({
      requiredPermissions: ["rental_properties:read"],
      containsContact: false,
    });
  });

  it("requires property read permission before detail lookup and omits notes", async () => {
    const properties = {
      detail: vi.fn().mockResolvedValue({
        id: propertyId,
        name: "晴川公寓",
        type: "apartment_building",
        customTypeName: null,
        countryCode: "CN",
        province: null,
        city: null,
        district: null,
        addressLine: "文三路 1 号",
        isActive: true,
        spaceCount: 12,
        rentableSpaceCount: 10,
        activeContractCount: 2,
        upcomingContractCount: 1,
        expiringSoonContractCount: 1,
        updatedAt: "2026-12-01T08:00:00.000Z",
        createdAt: "2026-01-01T08:00:00.000Z",
        note: "私人备注",
      }),
      list: vi.fn(),
    } as unknown as Pick<PropertiesService, "list" | "detail">;
    const spaces = {} as Pick<SpacesService, "search">;
    const registry = createRentalToolRegistry(createRentalPropertyTools({ properties, spaces }));
    const denied: RentalToolContext = {
      ...context,
      authContext: { ...auth, permissions: ["rental_spaces:read"] },
    };

    expect(registry.listAvailable(denied).map(({ name }) => name)).toEqual(["search_spaces"]);
    await expect(registry.execute(denied, "get_property", { id: propertyId })).rejects.toThrow();
    expect(properties.detail).not.toHaveBeenCalled();

    const result = await registry.execute(context, "get_property", { id: propertyId });
    expect(properties.detail).toHaveBeenCalledWith(auth, { id: propertyId });
    expect(result.content).toEqual({
      id: propertyId,
      name: "晴川公寓",
      type: "apartment_building",
      customTypeName: null,
      province: null,
      city: null,
      district: null,
      addressLine: "文三路 1 号",
      isActive: true,
      spaceCount: 12,
      rentableSpaceCount: 10,
      activeContractCount: 2,
      upcomingContractCount: 1,
      expiringSoonContractCount: 1,
    });
  });

  it("searches scoped rooms and returns candidate paths without notes", async () => {
    const properties = {} as Pick<PropertiesService, "list" | "detail">;
    const spaces = {
      search: vi.fn().mockResolvedValue({
        items: [
          {
            id: spaceId,
            propertyId,
            parentId: null,
            name: "302",
            code: "A-302",
            type: "room",
            customTypeName: null,
            isRentable: true,
            isActive: true,
            note: "备注含电话公寓，不可泄露",
            isEffectivelyActive: true,
            sortOrder: 1,
            hasChildren: false,
            leaseStatus: "vacant",
            leaseBlockedReason: null,
            hasUpcomingContract: false,
            path: [
              { id: propertyId, name: "晴川公寓" },
              { id: spaceId, name: "302" },
            ],
          },
        ],
        total: 1,
        page: 1,
        pageSize: 10,
      }),
    } as unknown as Pick<SpacesService, "search">;
    const registry = createRentalToolRegistry(createRentalPropertyTools({ properties, spaces }));

    const result = await registry.execute(context, "search_spaces", {
      propertyId,
      keyword: "302",
    });

    expect(spaces.search).toHaveBeenCalledWith(auth, {
      propertyId,
      keyword: "302",
      page: 1,
      pageSize: 10,
    });
    expect(result.content).toEqual({
      items: [
        {
          id: spaceId,
          propertyId,
          name: "302",
          code: "A-302",
          type: "room",
          isRentable: true,
          isActive: true,
          isEffectivelyActive: true,
          leaseStatus: "vacant",
          hasUpcomingContract: false,
          path: [
            { id: propertyId, name: "晴川公寓" },
            { id: spaceId, name: "302" },
          ],
        },
      ],
      total: 1,
      page: 1,
      pageSize: 10,
    });
    expect(context.pendingSpaceCandidates).toEqual([
      { propertyId, spaceId, path: ["晴川公寓", "302"] },
    ]);
  });

  it("merges room candidates from multiple properties searched in one turn", async () => {
    const secondPropertyId = "00000000-0000-4000-8000-000000000003";
    const secondSpaceId = "00000000-0000-4000-8000-000000000004";
    const properties = {} as Pick<PropertiesService, "list" | "detail">;
    const spaces = {
      search: vi.fn(async (_auth, input) => {
        const isFirst = input.propertyId === propertyId;
        const foundSpaceId = isFirst ? spaceId : secondSpaceId;
        const foundPropertyId = isFirst ? propertyId : secondPropertyId;
        return {
          items: [
            {
              id: foundSpaceId,
              propertyId: foundPropertyId,
              parentId: null,
              name: "302",
              code: "302",
              type: "room" as const,
              customTypeName: null,
              isRentable: true,
              isActive: true,
              isEffectivelyActive: true,
              sortOrder: 1,
              hasChildren: false,
              leaseStatus: "vacant" as const,
              leaseBlockedReason: null,
              hasUpcomingContract: false,
              path: [
                { id: foundPropertyId, name: isFirst ? "晴川公寓" : "西湖公寓" },
                { id: foundSpaceId, name: "302" },
              ],
            },
          ],
          total: 1,
          page: 1,
          pageSize: 10,
        };
      }),
    } as unknown as Pick<SpacesService, "search">;
    const registry = createRentalToolRegistry(createRentalPropertyTools({ properties, spaces }));
    const sameTurnContext: RentalToolContext = { ...context, userMessage: "查两个公寓的 302" };

    await registry.execute(sameTurnContext, "search_spaces", { propertyId, keyword: "302" });
    await registry.execute(sameTurnContext, "search_spaces", {
      propertyId: secondPropertyId,
      keyword: "302",
    });

    expect(sameTurnContext.pendingSpaceCandidates).toEqual([
      { propertyId, spaceId, path: ["晴川公寓", "302"] },
      { propertyId: secondPropertyId, spaceId: secondSpaceId, path: ["西湖公寓", "302"] },
    ]);
  });

  it("strictly rejects unrelated model fields before calling a service", async () => {
    const properties = { list: vi.fn(), detail: vi.fn() } as unknown as Pick<
      PropertiesService,
      "list" | "detail"
    >;
    const spaces = {} as Pick<SpacesService, "search">;
    const registry = createRentalToolRegistry(createRentalPropertyTools({ properties, spaces }));

    await expect(
      registry.execute(context, "list_properties", { page: 1, deleteAll: true }),
    ).rejects.toThrow();
    expect(properties.list).not.toHaveBeenCalled();
  });

  it("declares the same permissions as its existing controller operations", () => {
    const tools = createRentalPropertyTools({
      properties: {} as Pick<PropertiesService, "list" | "detail">,
      spaces: {} as Pick<SpacesService, "search">,
    });
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    const reflector = new Reflector();
    const controllerPermission = (handler: (...args: never[]) => unknown): unknown[] => {
      const permission = reflector.get(REQUIRE_PERMISSION_KEY, handler);
      return Array.isArray(permission) ? permission : [permission];
    };

    expect(byName.get("list_properties")?.requiredPermissions).toEqual(
      controllerPermission(PropertiesController.prototype.list),
    );
    expect(byName.get("get_property")?.requiredPermissions).toEqual(
      controllerPermission(PropertiesController.prototype.detail),
    );
    expect(byName.get("search_spaces")?.requiredPermissions).toEqual(
      controllerPermission(SpacesController.prototype.search),
    );
    for (const tool of tools) {
      expect(tool.inputSchema.toJSONSchema()).toMatchObject({ type: "object" });
    }
  });
});

describe("list_available_spaces", () => {
  const listAvailable = vi.fn();
  const registry = createRentalToolRegistry([createAvailableSpacesTool({ listAvailable })]);
  beforeEach(() => {
    listAvailable.mockReset();
  });

  it("空参数默认从组织内全部房产查询第一页", async () => {
    listAvailable.mockResolvedValueOnce({
      items: [],
      page: 1,
      pageSize: 10,
      total: 0,
      asOf: "2026-12-12T12:00:00",
    });
    const result = await registry.execute({ ...context }, "list_available_spaces", {});
    expect(listAvailable).toHaveBeenCalledExactlyOnceWith(auth, { page: 1, pageSize: 10 });
    expect(result.content).toMatchObject({ items: [], total: 0, hasMore: false });
  });

  it.each([
    ["rental_properties:read"],
    ["rental_spaces:read"],
  ] as const)("只有 %s 时不声明也不执行跨房产查询", async (permission) => {
    const scoped: RentalToolContext = {
      ...context,
      authContext: { ...auth, permissions: [permission] },
    };
    expect(registry.listAvailable(scoped)).toEqual([]);
    await expect(registry.execute(scoped, "list_available_spaces", {})).rejects.toMatchObject({
      status: 403,
    });
    expect(listAvailable).not.toHaveBeenCalled();
  });

  it("不能注入组织标识，错误不回显模型传入的键和值", async () => {
    await expect(
      registry.execute(context, "list_available_spaces", { organizationId: "foreign" }),
    ).rejects.toMatchObject({
      status: 400,
      errors: [{ field: "input", message: "请移除工具声明以外的参数。" }],
    });
    expect(listAvailable).not.toHaveBeenCalled();
  });

  it("不指定房产和关键词也能调用，分页不完整时不能据首条记录自动选房", async () => {
    const scoped: RentalToolContext = {
      authContext: auth,
      chatSpace: "organization",
      userMessage: "有哪些可租房间",
    };
    const item = {
      id: spaceId,
      propertyId,
      propertyName: "公寓",
      name: "302",
      code: null,
      type: "room",
      path: [{ id: spaceId, name: "302" }],
    };
    listAvailable.mockResolvedValueOnce({
      items: [item],
      page: 1,
      pageSize: 1,
      total: 2,
      asOf: "2026-12-12T12:00:00",
    });
    const result = await registry.execute(scoped, "list_available_spaces", {
      pageSize: 1,
      keyword: " ",
    });
    expect(listAvailable).toHaveBeenCalledWith(auth, { page: 1, pageSize: 1 });
    expect(result.content).toMatchObject({ total: 2, hasMore: true });
    expect(scoped.pendingSpaceCandidates).toEqual([]);
  });
});
