import type {
  RentalPropertyDetail,
  RentalPropertyPage,
  RentalSpaceSearchPage,
} from "@xpense/shared";
import { rentalSpaceTypes } from "@xpense/shared";
import { z } from "zod";
import { searchSpacesSchema } from "../rental/dto/search-spaces.dto.js";
import type { PropertiesService } from "../rental/properties.service.js";
import type { SpacesService } from "../rental/spaces.service.js";
import {
  defineRentalTool,
  type PendingSpaceCandidate,
  requireOrganizationAuthContext,
} from "./rental-tool-access.js";
import { normalizeRentalListInput, rentalListKeyword } from "./rental-tool-input.js";

const pageSchema = z.number().int().min(1).default(1);
const pageSizeSchema = z.number().int().min(1).max(20).default(10);

const listPropertiesInput = z.strictObject({
  keyword: rentalListKeyword,
  page: pageSchema,
  pageSize: pageSizeSchema,
});
const propertyInput = z.strictObject({ id: z.string().uuid() });
const searchSpacesInput = z.strictObject({
  propertyId: z.string().uuid(),
  keyword: searchSpacesSchema.shape.keyword,
  isEffectivelyActive: z.boolean().optional(),
  leaseStatus: searchSpacesSchema.shape.leaseStatus,
  page: pageSchema,
  pageSize: pageSizeSchema,
});

type RentalPropertyToolServices = {
  properties: Pick<PropertiesService, "list" | "detail">;
  spaces: Pick<SpacesService, "search">;
};

/** 组织范围内只读房产和空间工具；输出显式筛除备注等非业务字段。 */
export function createRentalPropertyTools({ properties, spaces }: RentalPropertyToolServices) {
  return [
    defineRentalTool({
      name: "list_properties",
      description: "分页列出当前组织房产，可按名称或地区搜索。查询全部时省略 keyword。",
      inputSchema: listPropertiesInput,
      requiredPermissions: ["rental_properties:read"],
      execute: async (context, input) =>
        projectPropertyPage(
          await properties.list(
            requireOrganizationAuthContext(context),
            normalizeRentalListInput(input),
          ),
        ),
    }),
    defineRentalTool({
      name: "get_property",
      description: "按房产标识读取当前组织的房产摘要。",
      inputSchema: propertyInput,
      requiredPermissions: ["rental_properties:read"],
      execute: async (context, input) =>
        projectPropertyDetail(
          await properties.detail(requireOrganizationAuthContext(context), input),
        ),
    }),
    defineRentalTool({
      name: "search_spaces",
      description:
        "在指定房产内按名称、编码、有效启用状态或租赁状态搜索空间。vacant 只代表自身空置，查当前可租请用 list_available_spaces。",
      inputSchema: searchSpacesInput,
      requiredPermissions: ["rental_spaces:read"],
      execute: async (context, input) => {
        const page = await spaces.search(requireOrganizationAuthContext(context), input);
        const pageIsComplete = page.total === page.items.length;
        const currentCandidates = context.currentSpaceSearchCandidates ?? [];
        context.currentSpaceSearchComplete =
          (context.currentSpaceSearchComplete ?? true) && pageIsComplete;
        context.currentSpaceSearchCandidates = pageIsComplete
          ? mergeSpaceCandidates(
              currentCandidates,
              page.items.map((space) => ({
                propertyId: space.propertyId,
                spaceId: space.id,
                path: space.path.map(({ name }) => name),
              })),
            )
          : currentCandidates;
        context.pendingSpaceCandidates = context.currentSpaceSearchComplete
          ? context.currentSpaceSearchCandidates
          : [];
        return projectSpacePage(page);
      },
    }),
  ];
}

/** 未指定房产时一次查询组织内全部可租空间，完整结果可供下一轮按路径或序号选择。 */
export function createAvailableSpacesTool(spaces: Pick<SpacesService, "listAvailable">) {
  return defineRentalTool({
    name: "list_available_spaces",
    description:
      "查询当前可出租的空间。默认跨全部房产，无需先查询房产、提供关键词或日期。仅查房间可传 type=room，可按房产ID、房产名或空间名称和编码筛选。已排除停用、不可出租和上下级合同占用。不能用于判断指定租期。",
    inputSchema: z.strictObject({
      propertyId: z.string().uuid().optional(),
      type: z.enum(rentalSpaceTypes).optional(),
      keyword: rentalListKeyword,
      page: pageSchema,
      pageSize: pageSizeSchema,
    }),
    requiredPermissions: ["rental_properties:read", "rental_spaces:read"],
    execute: async (context, input) => {
      const page = await spaces.listAvailable(
        requireOrganizationAuthContext(context),
        normalizeRentalListInput(input),
      );
      const complete = page.total === page.items.length;
      const candidates = complete
        ? page.items.map((space) => ({
            propertyId: space.propertyId,
            spaceId: space.id,
            path: [space.propertyName, ...space.path.map((node) => node.name)],
          }))
        : [];
      context.currentTurnSpaceTargets = undefined;
      context.currentSpaceSearchCandidates = candidates;
      context.currentSpaceSearchComplete = complete;
      context.pendingSpaceCandidates = candidates;
      return { ...page, hasMore: page.page * page.pageSize < page.total };
    },
  });
}

function mergeSpaceCandidates(
  existing: readonly PendingSpaceCandidate[],
  added: readonly PendingSpaceCandidate[],
) {
  const candidates = new Map(
    existing.map((candidate) => [`${candidate.propertyId}:${candidate.spaceId}`, candidate]),
  );
  for (const candidate of added) {
    candidates.set(`${candidate.propertyId}:${candidate.spaceId}`, candidate);
  }
  return [...candidates.values()];
}

function projectPropertyPage(page: RentalPropertyPage) {
  return {
    items: page.items.map((property) => ({
      id: property.id,
      name: property.name,
      type: property.type,
      customTypeName: property.customTypeName,
      province: property.province,
      city: property.city,
      district: property.district,
      addressLine: property.addressLine,
      isActive: property.isActive,
      spaceCount: property.spaceCount,
      rentableSpaceCount: property.rentableSpaceCount,
    })),
    total: page.total,
    page: page.page,
    pageSize: page.pageSize,
  };
}

function projectPropertyDetail(property: RentalPropertyDetail) {
  return {
    id: property.id,
    name: property.name,
    type: property.type,
    customTypeName: property.customTypeName,
    province: property.province,
    city: property.city,
    district: property.district,
    addressLine: property.addressLine,
    isActive: property.isActive,
    spaceCount: property.spaceCount,
    rentableSpaceCount: property.rentableSpaceCount,
    activeContractCount: property.activeContractCount,
    upcomingContractCount: property.upcomingContractCount,
    expiringSoonContractCount: property.expiringSoonContractCount,
  };
}

function projectSpacePage(page: RentalSpaceSearchPage) {
  return {
    items: page.items.map((space) => ({
      id: space.id,
      propertyId: space.propertyId,
      name: space.name,
      code: space.code,
      type: space.type,
      isRentable: space.isRentable,
      isActive: space.isActive,
      isEffectivelyActive: space.isEffectivelyActive,
      leaseStatus: space.leaseStatus,
      ...(space.leaseBlockedReason ? { leaseBlockedReason: space.leaseBlockedReason } : {}),
      hasUpcomingContract: space.hasUpcomingContract,
      path: space.path.map(({ id, name }) => ({ id, name })),
    })),
    total: page.total,
    page: page.page,
    pageSize: page.pageSize,
  };
}
