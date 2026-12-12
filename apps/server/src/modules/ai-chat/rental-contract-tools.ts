import {
  type RentalContractAvailability,
  type RentalContractDetail,
  type RentalContractPage,
  rentalContractDisplayStatuses,
} from "@xpense/shared";
import { z } from "zod";
import type { ContractReferenceService } from "../rental/contract-reference.service.js";
import type { ContractsService } from "../rental/contracts.service.js";
import { checkContractAvailabilitySchema } from "../rental/dto/check-contract-availability.dto.js";
import { resolveAvailabilityDateRange } from "./rental-availability-date.js";
import {
  contactFieldsForRequest,
  defineRentalTool,
  isAuthorizedContactTarget,
  requireOrganizationAuthContext,
  resolvePendingSpaceCandidate,
} from "./rental-tool-access.js";
import { normalizeRentalListInput, rentalListKeyword } from "./rental-tool-input.js";

const listContractsInput = z.strictObject({
  keyword: rentalListKeyword,
  propertyId: z.string().uuid().optional(),
  spaceId: z.string().uuid().optional(),
  status: z.enum(rentalContractDisplayStatuses).optional(),
  currentOnly: z.boolean().optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(20).default(10),
});
const contractNumberInput = z.strictObject({
  contractNumber: z.string().trim().min(1).max(100),
});
const contractContactInput = z.strictObject({
  contractNumber: z.string().trim().min(1).max(100),
  tenantName: z.string().trim().min(1).max(120),
});
const availabilityInput = z.strictObject({
  propertyId: z.string().uuid(),
  spaceId: z.string().uuid(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

type RentalContractToolServices = {
  contracts: Pick<ContractsService, "list" | "detail" | "checkAvailability">;
  reference: Pick<ContractReferenceService, "organizationToday">;
};

/** 合同只读工具只投影必要业务字段；联系方式与身份资料走独立请求 gate。 */
export function createRentalContractTools({ contracts, reference }: RentalContractToolServices) {
  return [
    defineRentalTool({
      name: "list_contracts",
      description: "按承租人、房间或合同编号查找当前组织的合同摘要。",
      inputSchema: listContractsInput,
      requiredPermissions: ["rental_contracts:read"],
      execute: async (context, input) => {
        const page = await contracts.list(
          requireOrganizationAuthContext(context),
          normalizeRentalListInput(input),
        );
        return projectContractPage(page);
      },
    }),
    defineRentalTool({
      name: "get_contract",
      description: "根据租赁合同编号读取租期、房间和承租方摘要。",
      inputSchema: contractNumberInput,
      requiredPermissions: ["rental_contracts:read"],
      execute: async (context, input) => {
        const auth = requireOrganizationAuthContext(context);
        const page = await contracts.list(auth, {
          keyword: input.contractNumber,
          page: 1,
          pageSize: 100,
        });
        const exact = page.items.filter((item) =>
          matchesContractNumber(item, input.contractNumber),
        );
        if (exact.length !== 1 || !exact[0]) {
          return {
            status: exact.length === 0 ? "not_found" : "needs_clarification",
            candidates: exact.map(projectContractCandidate),
          };
        }
        return projectContractDetail(await contracts.detail(auth, { id: exact[0].id }));
      },
    }),
    defineRentalTool({
      name: "get_contract_contacts",
      description:
        "仅在用户明确询问联系方式且合同、承租人已由用户指定或从服务端候选中选定时读取电话或邮箱。",
      inputSchema: contractContactInput,
      requiredPermissions: ["rental_contracts:read"],
      requiresExplicitContactRequest: true,
      execute: async (context, input) => {
        if (
          !isAuthorizedContactTarget(context, {
            contractNumber: input.contractNumber,
            tenantName: input.tenantName,
          })
        ) {
          return { status: "needs_clarification", message: "请先明确合同和承租人。" };
        }

        const auth = requireOrganizationAuthContext(context);
        const page = await contracts.list(auth, {
          keyword: input.contractNumber,
          page: 1,
          pageSize: 100,
        });
        const matches = page.items.filter(
          (item) =>
            matchesContractNumber(item, input.contractNumber) &&
            item.tenantNames.includes(input.tenantName),
        );
        if (matches.length !== 1 || !matches[0]) {
          return {
            status: matches.length === 0 ? "not_found" : "needs_clarification",
            candidates: matches.map(projectContractCandidate),
          };
        }

        const detail = await contracts.detail(auth, { id: matches[0].id });
        const parties = detail.parties.filter((party) => party.name === input.tenantName);
        if (parties.length !== 1 || !parties[0]) {
          return {
            status: parties.length === 0 ? "not_found" : "needs_clarification",
            tenantName: input.tenantName,
            candidates: parties.map(({ validFrom, validTo }) => ({ validFrom, validTo })),
          };
        }
        const party = parties[0];
        const contacts = contactFieldsForRequest(context).flatMap((field) => {
          const value = field === "phone" ? party.phone : party.email;
          return value ? [{ type: field, value }] : [];
        });
        return contacts.length > 0
          ? {
              status: "found",
              contractNumber: matches[0].contractNumber,
              tenantName: party.name,
              contacts,
            }
          : {
              status: "not_available",
              contractNumber: matches[0].contractNumber,
              tenantName: party.name,
            };
      },
    }),
    defineRentalTool({
      name: "check_availability",
      description:
        "检查一个已选定房间在用户原话指定日期范围内是否可租；相对月份按组织本地日历展开。",
      inputSchema: availabilityInput,
      requiredPermissions: ["rental_contracts:read"],
      execute: async (context, input) => {
        const auth = requireOrganizationAuthContext(context);
        if (
          context.pendingSpaceCandidates &&
          (resolvePendingSpaceCandidate(context)?.propertyId !== input.propertyId ||
            resolvePendingSpaceCandidate(context)?.spaceId !== input.spaceId)
        ) {
          return { status: "needs_clarification", message: "请从已列出的房间候选中选择一个。" };
        }
        let range =
          input.startDate && input.endDate
            ? { startDate: input.startDate, endDate: input.endDate }
            : undefined;
        if (!input.startDate && !input.endDate) {
          const today = await reference.organizationToday(auth.organizationId);
          range = resolveAvailabilityDateRange(context.userMessage, today);
        }
        if (!range) {
          return { status: "needs_clarification", message: "请提供明确的日期或日期范围。" };
        }
        const dto = checkContractAvailabilitySchema.parse({
          propertyId: input.propertyId,
          spaceIds: [input.spaceId],
          startDate: range.startDate,
          endDate: range.endDate,
        });
        const result = await contracts.checkAvailability(auth, dto);
        return projectAvailability(result, dto.startDate, dto.endDate);
      },
    }),
  ];
}

function projectContractPage(page: RentalContractPage) {
  return {
    items: page.items.map(projectContractCandidate),
    total: page.total,
    page: page.page,
    pageSize: page.pageSize,
  };
}

function projectContractCandidate(contract: RentalContractPage["items"][number]) {
  return {
    id: contract.id,
    propertyName: contract.propertyName,
    contractNumber: contract.contractNumber,
    externalContractNumber: contract.externalContractNumber,
    lifecycleStatus: contract.lifecycleStatus,
    displayStatus: contract.displayStatus,
    startDate: contract.startDate,
    endDate: contract.endDate,
    actualEndDate: contract.actualEndDate,
    tenantNames: contract.tenantNames,
    spaceNames: contract.spaceNames,
  };
}

function projectContractDetail(contract: RentalContractDetail) {
  return {
    ...projectContractCandidate(contract),
    spaces: contract.spaces.map((space) => ({
      spaceName: space.spaceName,
      spaceCode: space.spaceCode,
      spacePath: space.spacePath.map(({ name }) => ({ name })),
    })),
    billingAnchor: contract.billingAnchor,
    paymentIntervalMonths: contract.paymentIntervalMonths,
    dueDaysBefore: contract.dueDaysBefore,
    hasScheduledTermination: contract.hasScheduledTermination,
    terminationDate: contract.terminationDate,
  };
}

function projectAvailability(
  result: RentalContractAvailability,
  startDate: string,
  endDate: string,
) {
  return {
    startDate: startDate.slice(0, 10),
    endDate: endDate.slice(0, 10),
    available: result.available,
    conflicts: result.conflicts.map(({ contractNumber, spaceName }) => ({
      contractNumber,
      spaceName,
    })),
  };
}

function matchesContractNumber(
  contract: RentalContractPage["items"][number],
  contractNumber: string,
): boolean {
  return (
    contract.contractNumber.toLocaleLowerCase() === contractNumber.toLocaleLowerCase() ||
    contract.externalContractNumber?.toLocaleLowerCase() === contractNumber.toLocaleLowerCase()
  );
}
