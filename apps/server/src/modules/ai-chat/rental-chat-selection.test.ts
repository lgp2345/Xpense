import { describe, expect, it } from "vitest";

import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import {
  initializeRentalChatSelection,
  needsRoomChoice,
  saveSelection,
} from "./rental-chat-selection.js";
import type { RentalToolContext } from "./rental-tool-access.js";

const auth: SessionAuthContext = {
  accessScope: "organization",
  userId: "user-1",
  sessionId: "session-1",
  organizationId: "organization-1",
  isSuperAdmin: false,
  permissions: ["rental_contracts:read"],
};

const roomCandidates = [
  { propertyId: "property-a", spaceId: "space-a", path: ["A 栋", "302"] },
  { propertyId: "property-b", spaceId: "space-b", path: ["B 栋", "302"] },
];

function context(userMessage: string): RentalToolContext {
  return { authContext: auth, chatSpace: "organization", userMessage };
}

describe("rental chat selection", () => {
  it("restores server candidates and hints the model only with the user-selected room IDs", () => {
    const initialized = initializeRentalChatSelection(
      { pendingSpaceCandidates: roomCandidates },
      "第二个，查合同",
    );

    expect(initialized.context.pendingSpaceCandidates).toEqual(roomCandidates);
    expect(initialized.context.currentTurnSpaceTargets).toEqual([roomCandidates[1]]);
    expect(initialized.systemGuidance).toContain("property-b");
    expect(initialized.systemGuidance).toContain("space-b");
    expect(initialized.systemGuidance).not.toContain("space-a");
  });

  it("resolves a unique room number and rejects an ambiguous repeated room number", () => {
    const unique = initializeRentalChatSelection(
      { pendingSpaceCandidates: [roomCandidates[0]] },
      "302 的合同",
    );
    const ambiguous = initializeRentalChatSelection(
      { pendingSpaceCandidates: roomCandidates },
      "302 的合同",
    );

    expect(unique.context.currentTurnSpaceTargets).toEqual([roomCandidates[0]]);
    expect(ambiguous.context.currentTurnSpaceTargets).toBeUndefined();
  });

  it("requires tool IDs to match the selected candidate from the original user turn", () => {
    const selected = initializeRentalChatSelection(
      { pendingSpaceCandidates: roomCandidates },
      "第二个，查合同",
    ).context;
    const toolContext: RentalToolContext = { ...context("第二个，查合同"), ...selected };

    expect(
      needsRoomChoice(toolContext, "check_availability", {
        propertyId: "property-b",
        spaceId: "space-b",
      }),
    ).toBe(false);
    expect(
      needsRoomChoice(toolContext, "check_availability", {
        propertyId: "property-a",
        spaceId: "space-a",
      }),
    ).toBe(true);
  });

  it("does not let old room candidates block an explicit exact contract lookup", () => {
    const toolContext: RentalToolContext = {
      ...context("请查合同 R-2026-18"),
      pendingSpaceCandidates: roomCandidates,
    };

    expect(needsRoomChoice(toolContext, "get_contract", { contractNumber: "R-2026-18" })).toBe(
      false,
    );
    expect(needsRoomChoice(toolContext, "list_contracts", { keyword: "R-2026-18" })).toBe(false);
    expect(needsRoomChoice(toolContext, "list_contracts", { keyword: "R-2026-180" })).toBe(true);
  });

  it("saves only confirmed contract candidates and clears contact fields after returning contact data", () => {
    const request = context("请查合同 R-2026-18 的到期日");
    const result = {
      status: "found",
      contractNumber: "R-2026-18",
      tenantName: "王小明",
      contacts: [{ type: "phone", value: "13800000000" }],
    };

    const selection = saveSelection(request, "get_contract_contacts", result, true);

    expect(selection).toEqual({
      pendingSpaceCandidates: undefined,
      pendingContactAuthorization: {
        fields: [],
        candidates: [{ contractNumber: "R-2026-18", tenantName: "王小明" }],
      },
    });
    expect(JSON.stringify(selection)).not.toContain("13800000000");
  });

  it("stores ordinary contract results as candidates without granting contact fields", () => {
    const request = context("查询合同 R-2026-18 的到期日");
    const selection = saveSelection(request, "get_contract", {
      contractNumber: "R-2026-18",
      tenantNames: ["王小明"],
    });

    expect(selection).toEqual({
      pendingSpaceCandidates: undefined,
      pendingContactAuthorization: {
        fields: [],
        candidates: [{ contractNumber: "R-2026-18", tenantName: "王小明" }],
      },
    });
  });
});

it("房号必须完整匹配，省略共同房产名时可以按楼栋和房号消歧", () => {
  const rooms = roomCandidates.map((room) => ({ ...room, path: ["公寓", ...room.path] }));
  expect(
    initializeRentalChatSelection({ pendingSpaceCandidates: rooms }, "B栋302").context
      .currentTurnSpaceTargets,
  ).toEqual([rooms[1]]);
  expect(
    initializeRentalChatSelection({ pendingSpaceCandidates: [rooms[0]] }, "查1302租客电话").context
      .currentTurnSpaceTargets,
  ).toBeUndefined();
});

it("按楼栋选房可以延续明确请求，改问到期日则终止", () => {
  const previous = { pendingSpaceCandidates: roomCandidates, roomContactFields: ["phone"] };
  expect(initializeRentalChatSelection(previous, "B栋").context.requestedFields).toEqual(["phone"]);
  expect(initializeRentalChatSelection(previous, "B栋的到期日").context.requestedFields).toEqual(
    [],
  );
});

it.each([
  "他的电话先不用查，只查到期日",
  "他的电话不需要了，查到期日",
  "他的电话和邮箱都不要",
])("字段后否定不授权 %s", (question) => {
  const previous = {
    pendingContactAuthorization: {
      fields: [],
      candidates: [{ contractNumber: "C1", tenantName: "甲" }],
    },
  };
  expect(initializeRentalChatSelection(previous, question).context.requestedFields).toEqual([]);
});
it("新问题明确给出账单 ID 时不受旧房间候选影响", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const request = { ...context(`查询账单 ${id}`), pendingSpaceCandidates: roomCandidates };
  expect(needsRoomChoice(request, "get_bill", { id })).toBe(false);
  expect(needsRoomChoice(request, "get_bill", { id: "other" })).toBe(true);
});

it.each([
  "他的电话打不通，合同什么时候到期？",
  "他的邮箱退信了，查一下下个月的账单",
  "他没有电话，查一下租期",
  "查合同到期日，租客电话打不通",
])("陈述中提及字段不授权 %s", (question) => {
  const previous = {
    pendingContactAuthorization: {
      fields: [],
      candidates: [{ contractNumber: "C1", tenantName: "甲" }],
    },
  };
  expect(initializeRentalChatSelection(previous, question).context.requestedFields).toEqual([]);
});
it("只返回真正询问的字段", () => {
  const previous = {
    pendingContactAuthorization: {
      fields: [],
      candidates: [{ contractNumber: "C1", tenantName: "甲" }],
    },
  };
  expect(
    initializeRentalChatSelection(previous, "他的电话打不通，邮箱呢？").context.requestedFields,
  ).toEqual(["email"]);
});

it("明确改查全组织账单不延续上一轮选房", () => {
  const userMessage = "不用查房间了，列出全组织待收账单";
  const previous = initializeRentalChatSelection(
    { pendingSpaceCandidates: roomCandidates },
    userMessage,
  );
  expect(needsRoomChoice({ ...context(userMessage), ...previous.context }, "list_bills", {})).toBe(
    false,
  );
});

it.each([
  "他的电话打不通请给我邮箱",
  "他的电话打不通邮箱呢",
  "请查承租人甲的邮箱地址",
  "承租人甲的邮箱地址是多少",
])("仅授权被询问的连续字段 %s", (question) => {
  const previous = {
    pendingContactAuthorization: {
      fields: [],
      candidates: [{ contractNumber: "C1", tenantName: "甲" }],
    },
  };
  expect(initializeRentalChatSelection(previous, question).context.requestedFields).toEqual([
    "email",
  ]);
});
