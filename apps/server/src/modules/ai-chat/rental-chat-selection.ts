import { z } from "zod";
import { billDetailSchema } from "../rental/dto/bill-detail.dto.js";
import { followUpContactFields } from "./rental-contact-access.js";

import {
  explicitContactFields,
  hasReturnedContactData,
  isPureContactCandidateSelection,
  type PendingContactCandidate,
  type RentalToolContext,
  resolvePendingContactCandidate,
  resolvePendingSpaceCandidate,
} from "./rental-tool-access.js";

const contactField = z.enum(["phone", "email"]);
const contactCandidate = z.object({
  contractNumber: z.string(),
  tenantName: z.string(),
});
const spaceCandidate = z.object({
  propertyId: z.string(),
  spaceId: z.string(),
  path: z.array(z.string()),
});
const selectionSchema = z.object({
  pendingSpaceCandidates: z.array(spaceCandidate).optional(),
  roomContactFields: z.array(contactField).optional(),
  pendingContactAuthorization: z
    .object({
      fields: z.array(contactField),
      candidates: z.array(contactCandidate),
    })
    .optional(),
});
const contract = z.object({
  contractNumber: z.string(),
  tenantNames: z.array(z.string()),
});
const contractPage = z.object({ items: z.array(contract), total: z.number() });
const contractLookup = z.object({ contractNumber: z.string() });
const contractListLookup = z.object({ keyword: z.string().optional() });
const selectedSpaceLookup = z.object({
  spaceId: z.string(),
  propertyId: z.string().optional(),
});

/** 将持久候选解析为本轮用户明确选中的唯一目标，并生成内部 ID 提示。 */
export function initializeRentalChatSelection(value: unknown, userMessage: string) {
  // 用户明确退出选房或改查整个组织时，不再沿用之前的候选和联系方式意图。
  const changedScope =
    /(?:不用|不再|不要|先不)(?:查|选|看)(?:这个|该)?房间|(?:全组织|整个组织|所有房产|全部房产)/.test(
      userMessage,
    );
  const restored = changedScope ? {} : (selectionSchema.safeParse(value).data ?? {});
  const selectionContext = { ...restored, userMessage };
  const room = resolvePendingSpaceCandidate(selectionContext);
  const direct = explicitContactFields(userMessage);
  const follow = followUpContactFields(userMessage);
  const compact = (value: string) => value.replace(/[\s，,。！!]/g, "").toLowerCase();
  const roomOnly =
    room &&
    room.path.reduce((text, part) => text.replace(compact(part), ""), compact(userMessage)) === "";
  const pure = roomOnly || isPureContactCandidateSelection(userMessage);
  const contact =
    follow.length || pure ? resolvePendingContactCandidate(selectionContext) : undefined;
  const fields = direct.length
    ? direct
    : follow.length && contact
      ? follow
      : pure
        ? ((room
            ? restored.roomContactFields
            : contact
              ? restored.pendingContactAuthorization?.fields
              : []) ?? [])
        : [];
  const contactTargets = contact && fields.length ? [contact] : undefined;
  const spaceTargets = room ? [room] : undefined;
  const guidance = [
    spaceTargets?.[0]
      ? `用户已从服务端房间候选中选中一项，房产 ID 为 ${spaceTargets[0].propertyId}，房间 ID 为 ${spaceTargets[0].spaceId}；只可将该 ID 用于本轮房间查询。`
      : "",
    contactTargets?.[0]
      ? `本轮联系方式请求只匹配服务端合同候选 ${contactTargets[0].contractNumber} / ${contactTargets[0].tenantName}。`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    context: {
      pendingSpaceCandidates: restored.pendingSpaceCandidates,
      requestedFields: fields,
      ...(spaceTargets ? { currentTurnSpaceTargets: spaceTargets } : {}),
      ...(contactTargets ? { currentTurnContactTargets: contactTargets } : {}),
      currentSpaceSearchCandidates: restored.pendingSpaceCandidates ?? [],
      currentSpaceSearchComplete: true,
    },
    systemGuidance: guidance,
  };
}

/** 防止模型用旧的房间候选调用需要唯一房间标识的工具。 */
export function needsRoomChoice(context: RentalToolContext, name: string, input: unknown): boolean {
  if (
    !context.pendingSpaceCandidates ||
    ["list_properties", "get_property", "search_spaces", "list_available_spaces"].includes(name)
  )
    return false;
  if (name === "get_bill") {
    const bill = billDetailSchema.safeParse(input);
    return !bill.success || !context.userMessage.includes(bill.data.id);
  }
  if (!resolvePendingSpaceCandidate(context) && isExactContractLookup(context, name, input))
    return false;
  const selected = resolvePendingSpaceCandidate(context);
  if (!selected) return true;
  if (name !== "list_contracts" && name !== "check_availability") return true;
  const lookup = selectedSpaceLookup.safeParse(input);
  return (
    !lookup.success ||
    lookup.data.spaceId !== selected.spaceId ||
    (lookup.data.propertyId !== undefined && lookup.data.propertyId !== selected.propertyId)
  );
}

/** 仅保留服务端合同、房间候选；真实联系方式值永不写入选择记录。 */
export function saveSelection(
  context: RentalToolContext,
  name: string,
  content: unknown,
  containsContact = hasReturnedContactData(content),
) {
  const fields = context.requestedFields ?? explicitContactFields(context.userMessage);
  if (name === "search_spaces" || name === "list_available_spaces") context.nextContact = undefined;
  if (name === "list_contracts" || name === "get_contract") {
    const page = contractPage.safeParse(content);
    const detail = contract.safeParse(content);
    const contracts =
      page.success && page.data.total === page.data.items.length
        ? page.data.items
        : detail.success
          ? [detail.data]
          : [];
    const candidates = uniqueContactCandidates(
      contracts.flatMap((item) =>
        item.tenantNames.map((tenantName) => ({
          contractNumber: item.contractNumber,
          tenantName,
        })),
      ),
    );
    if (
      name === "list_contracts" &&
      resolvePendingSpaceCandidate(context) &&
      candidates.length === 1
    ) {
      context.currentTurnContactTargets = candidates;
    }
    context.nextContact = candidates.length ? { fields, candidates } : undefined;
    context.pendingSpaceCandidates = undefined;
    context.currentTurnSpaceTargets = undefined;
    context.currentSpaceSearchCandidates = [];
    context.currentSpaceSearchComplete = true;
  }

  if (name === "get_contract_contacts" && containsContact) {
    const target = contactCandidate.safeParse(content);
    context.nextContact = target.success ? { fields: [], candidates: [target.data] } : undefined;
  }
  const pendingSpaceCandidates = context.pendingSpaceCandidates;
  const pendingContactAuthorization = context.nextContact;
  return pendingSpaceCandidates || pendingContactAuthorization
    ? {
        pendingSpaceCandidates,
        pendingContactAuthorization,
        ...(pendingSpaceCandidates && fields.length ? { roomContactFields: fields } : {}),
      }
    : null;
}

function isExactContractLookup(context: RentalToolContext, name: string, input: unknown): boolean {
  if (name === "get_contract") {
    const parsed = contractLookup.safeParse(input);
    return (
      parsed.success &&
      messageContainsExactIdentifier(context.userMessage, parsed.data.contractNumber)
    );
  }
  if (name === "list_contracts") {
    const parsed = contractListLookup.safeParse(input);
    return (
      parsed.success &&
      typeof parsed.data.keyword === "string" &&
      messageContainsExactIdentifier(context.userMessage, parsed.data.keyword)
    );
  }
  return false;
}

function messageContainsExactIdentifier(message: string, identifier: string): boolean {
  if (!identifier.trim() || !message.includes("合同")) return false;
  const escaped = identifier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`合同(?:编号|号)?[：: \\t]*${escaped}(?=$|[^A-Za-z0-9])`, "i").test(message);
}

function uniqueContactCandidates(
  candidates: readonly PendingContactCandidate[],
): PendingContactCandidate[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = `${candidate.contractNumber}\u0000${candidate.tenantName}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
