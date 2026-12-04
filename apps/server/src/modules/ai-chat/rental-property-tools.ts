import type {
  RentalPropertyDetail,
  RentalPropertyPage,
  RentalSpaceSearchPage,
} from "@xpense/shared";
import { z } from "zod";

import type { PropertiesService } from "../rental/properties.service.js";
import type { SpacesService } from "../rental/spaces.service.js";
import {
  defineRentalTool,
  type PendingSpaceCandidate,
  requireOrganizationAuthContext,
} from "./rental-tool-access.js";

const pageSchema = z.number().int().min(1).default(1);
const pageSizeSchema = z.number().int().min(1).max(20).default(10);

const listPropertiesInput = z.strictObject({
  keyword: z.string().trim().min(1).max(200).optional(),
  page: pageSchema,
  pageSize: pageSizeSchema,
});
const propertyInput = z.strictObject({ id: z.string().uuid() });
const searchSpacesInput = z.strictObject({
  propertyId: z.string().uuid(),
  keyword: z.string().trim().max(200).default(""),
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
      description: "按名称或地区查找当前组织的房产，返回分页房产摘要。",
      inputSchema: listPropertiesInput,
      requiredPermissions: ["rental_properties:read"],
      execute: async (context, input) =>
        projectPropertyPage(await properties.list(requireOrganizationAuthContext(context), input)),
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
      description: "在指定房产内搜索空间，并返回可用于消歧的房间路径候选。",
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
      hasUpcomingContract: space.hasUpcomingContract,
      path: space.path.map(({ id, name }) => ({ id, name })),
    })),
    total: page.total,
    page: page.page,
    pageSize: page.pageSize,
  };
}
