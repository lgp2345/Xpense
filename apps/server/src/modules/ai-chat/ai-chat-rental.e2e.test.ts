import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { login, TEST_PHONES, testIds } from "../../test/auth-test-helpers.js";
import { mockChatGenerationStorage } from "../../test/chat-generation-fixture.js";
import { createTestApp } from "../../test/create-test-app.js";
import { rentalBillingSource } from "../../test/rental-billing-fixtures.js";
import { rentalTestIds } from "../../test/rental-test-state.js";
import { BillsReadService } from "../rental/bills-read.service.js";
import { ContractReferenceService } from "../rental/contract-reference.service.js";
import { ContractsService } from "../rental/contracts.service.js";
import { PropertiesService } from "../rental/properties.service.js";
import { SpacesService } from "../rental/spaces.service.js";
import { AiChatRepository } from "./ai-chat.repository.js";
import { ChatGenerationRepository, type NewChatRun } from "./chat-generation.repository.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

type Row = NewChatRun["history"][number];
type Prompt = {
  messages: { role: string; content: string }[];
  tools?: { function: { name: string } }[];
};
type Step = string | { name: string; input: object; beforeReply?: () => void; partial?: string };

// 模拟模型网络、聊天存储和部分租赁查询。HTTP、IAM、模型分片、工具注册、上下文和历史裁剪走生产实现。
async function setup(phone: string = TEST_PHONES.viewer) {
  vi.stubEnv("OPEN_API_KEY", "test-only");
  vi.stubEnv("OPEN_API_BASE_URL", "https://chat.example.test/v1");
  vi.stubEnv("OPEN_API_MODEL", "custom-chat");
  const prompts: Prompt[] = [],
    steps: Step[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    prompts.push(await new Request(input, init).json());
    const step = steps.shift();
    if (!step) throw Error("未安排的模型调用");
    if (typeof step !== "string") step.beforeReply?.();
    const delta =
      typeof step === "string"
        ? { content: step }
        : {
            content: step.partial,
            tool_calls: [
              {
                index: 0,
                id: randomUUID(),
                type: "function",
                function: { name: step.name, arguments: JSON.stringify(step.input) },
              },
            ],
          };
    const chunk = {
      choices: [
        {
          index: 0,
          delta: { role: "assistant", ...delta },
          finish_reason: typeof step === "string" ? "stop" : "tool_calls",
        },
      ],
    };
    return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
      headers: { "Content-Type": "text/event-stream" },
    });
  });
  const { app, state } = await createTestApp({ rental: true });
  const { accessToken } = await login(app, phone);
  const headers = { authorization: `Bearer ${accessToken}` };
  const conversationId = randomUUID();
  const rows = mockChatGenerationStorage(app.get(ChatGenerationRepository));
  const history = new AiChatRepository({
    update: () => ({ set: () => ({ where: async () => {} }) }),
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async () =>
              rows
                .toReversed()
                .map(
                  ({
                    id,
                    sequence,
                    clientRequestId,
                    role,
                    status,
                    content,
                    requiredPermissions,
                  }) => ({
                    id,
                    sequence,
                    clientRequestId,
                    role,
                    status,
                    content,
                    requiredPermissions,
                  }),
                ),
          }),
        }),
      }),
    }),
  } as never);
  vi.spyOn(history, "find").mockResolvedValue({ id: conversationId } as never);
  vi.spyOn(app.get(AiChatRepository), "history").mockImplementation(history.history.bind(history));
  vi.spyOn(app.get(ContractReferenceService), "organizationToday").mockResolvedValue("2026-12-03");
  const { contract } = rentalBillingSource({ tenantNames: ["小林"] });
  contract.parties = contract.parties.map((p) => ({
    ...p,
    name: "小林",
    phone: "合成电话",
    email: "tenant@example.test",
  }));
  const contracts = app.get(ContractsService);
  vi.spyOn(contracts, "list").mockResolvedValue({
    items: [contract],
    page: 1,
    pageSize: 10,
    total: 1,
  });
  const detail = vi.spyOn(contracts, "detail").mockResolvedValue(contract);
  const bills = vi.spyOn(app.get(BillsReadService), "list").mockResolvedValue({
    items: [],
    page: 1,
    pageSize: 10,
    total: 0,
    coverage: null,
    totals: {
      byCurrency: [{ currencyCode: "CNY", rentAmountMinor: 917321, depositAmountMinor: 0 }],
    },
  });
  async function send(
    question: string | { retryMessageId: string },
    clientRequestId: string = randomUUID(),
    space = "organization",
  ) {
    const res = await app.inject({
      method: "POST",
      url: "/api/ai-chat/messages/send",
      headers,
      payload: {
        conversationId,
        clientRequestId,
        space,
        ...(typeof question === "string" ? { text: question } : question),
      },
    });
    expect(res.statusCode).toBe(200);
    return res.body;
  }
  async function read() {
    const res = await app.inject({
      method: "GET",
      headers,
      url: `/api/ai-chat/messages/list?space=organization&conversationId=${conversationId}`,
    });
    expect(res.statusCode).toBe(200);
    return res.json().data.items as Row[];
  }
  const role = state.roles.get(testIds.viewerRole);
  if (!role) throw Error("缺少测试角色");
  return { app, state, role, rows, prompts, steps, send, read, detail, bills, contract };
}

it("合同与账单的组合回复及总结随撤权隐藏，重放不请求模型，后续提示不含旧金额", async () => {
  const h = await setup();
  try {
    const id = randomUUID();
    h.steps.push(
      { name: "list_contracts", input: {} },
      "合同年底到期",
      { name: "list_bills", input: {} },
      "合同账单917321",
      "总结917321",
    );
    await h.send("查询合同");
    expect(await h.send("再查账单", id)).toContain("917321");
    expect(JSON.stringify(h.prompts.at(-1)?.messages)).toContain("917321");
    await h.send("总结");
    expect(h.rows.at(-1)?.requiredPermissions.sort()).toEqual([
      "rental_bills:read",
      "rental_contracts:read",
    ]);
    h.role.permissions = ["rental_contracts:read"];
    const history = await h.read();
    expect(history.filter((r) => r.role === "assistant").map((r) => r.content)).toEqual([
      "合同年底到期",
      "当前无权查看",
      "当前无权查看",
    ]);
    const count = h.prompts.length;
    expect(await h.send("再查账单", id)).toContain("当前无权查看");
    expect(h.prompts).toHaveLength(count);
    h.steps.push("仅可查合同");
    await h.send("继续");
    expect(JSON.stringify(h.prompts.at(-1))).not.toContain("917321");
    expect(h.bills).toHaveBeenCalledOnce();
  } finally {
    await h.app.close();
  }
});

it("工具之间撤权中止，部分回复受保护，手动重试按原问题重新授权", async () => {
  const h = await setup();
  try {
    h.steps.push(
      { name: "list_bills", input: {} },
      {
        name: "list_contracts",
        input: {},
        partial: "部分917321",
        beforeReply: () => {
          h.role.permissions = [];
        },
      },
    );
    const id = randomUUID();
    const response = await h.send("查账单和合同", id);
    expect(response).toContain('"status":"failed"');
    expect(response).toContain("部分917321");
    expect((await h.read()).at(-1)?.content).toBe("当前无权查看");
    expect(await h.send("查账单和合同", id)).not.toContain("917321");
    const failed = h.rows.at(-1);
    if (!failed) throw Error("缺少失败回复");
    h.steps.push("无查询权限");
    expect(await h.send({ retryMessageId: failed.id })).toContain("无查询权限");
    expect(h.prompts.at(-1)?.messages.at(-1)?.content).toBe("查账单和合同");
    expect(h.prompts.at(-1)?.tools ?? []).toEqual([]);
    expect(JSON.stringify(h.prompts.at(-1))).not.toContain("917321");
  } finally {
    await h.app.close();
  }
});

it("普通查合同、逐字段追问、再问普通问题时按轮隔离联系方式", async () => {
  const h = await setup();
  try {
    const target = { contractNumber: h.contract.contractNumber, tenantName: "小林" };
    h.steps.push(
      { name: "get_contract", input: { contractNumber: target.contractNumber } },
      "小林合同年底到期",
    );
    await h.send(`查询合同 ${target.contractNumber} 到期日`);
    expect(JSON.stringify(h.prompts)).not.toMatch(/合成电话|tenant@example/);
    h.steps.push({ name: "get_contract_contacts", input: target }, "合成电话");
    expect(await h.send("他的电话呢")).toContain("合成电话");
    expect(JSON.stringify(h.prompts.at(-1))).not.toContain("tenant@example");
    h.steps.push({ name: "get_contract_contacts", input: target }, "tenant@example.test");
    expect(await h.send("他的邮箱呢")).toContain("tenant@example.test");
    expect(JSON.stringify(h.prompts.at(-1))).not.toContain("合成电话");
    const availability = vi
      .spyOn(h.app.get(ContractsService), "checkAvailability")
      .mockResolvedValue({ available: true, conflicts: [] });
    h.steps.push(
      {
        name: "check_availability",
        input: {
          propertyId: rentalTestIds.property,
          spaceId: rentalTestIds.childSpace,
          startDate: "2027-01-01",
          endDate: "2027-01-31",
        },
      },
      "2027 年 1 月可租",
    );
    expect(await h.send("这间房 2027 年 1 月可租吗")).toContain("可租");
    expect(availability).toHaveBeenCalledOnce();
    expect(JSON.stringify(h.prompts.at(-1))).not.toMatch(
      /合成电话|tenant@example|get_contract_contacts/,
    );
    expect(h.detail).toHaveBeenCalledTimes(3);
  } finally {
    await h.app.close();
  }
});

it("超级管理员的个人和平台聊天均不携带租赁工具", async () => {
  const h = await setup(TEST_PHONES.super);
  try {
    for (const space of ["personal", "platform"]) {
      h.steps.push("普通回答");
      expect(await h.send("你好", randomUUID(), space)).toContain("普通回答");
      expect(h.prompts.at(-1)?.tools ?? []).toEqual([]);
    }
  } finally {
    await h.app.close();
  }
});

it("同名房间按组织隔离，选定之前不能查询合同或账单", async () => {
  const h = await setup();
  try {
    const { property: propertyId, foreignProperty, foreignSpace, childSpace } = rentalTestIds;
    const other = h.state.rental.spaces.get(foreignSpace);
    if (!other) throw Error("缺少另一组织房间");
    other.name = "302";
    const ids = [childSpace, randomUUID()] as const;
    const items = ids.map((id, i) => ({
      ...h.state.rental.spaces.get(childSpace),
      id,
      name: "302",
      isEffectivelyActive: true,
      hasChildren: false,
      path: [
        { id: randomUUID(), name: i ? "乙栋" : "甲栋" },
        { id, name: "302" },
      ],
    }));
    h.state.rentalQuery.registerRead(
      "spaces.search",
      [testIds.organization, propertyId, { keyword: "302", page: 1, pageSize: 10 }],
      { items, total: 2, page: 1, pageSize: 10 },
    );
    vi.spyOn(h.app.get(ContractReferenceService), "listSpaceLeaseStates").mockResolvedValue(
      new Map(),
    );
    const list = vi.mocked(h.app.get(ContractsService).list);
    h.steps.push(
      { name: "search_spaces", input: { propertyId: foreignProperty, keyword: "302" } },
      { name: "search_spaces", input: { propertyId, keyword: "302" } },
      { name: "list_contracts", input: { spaceId: ids[0] } },
      { name: "list_bills", input: {} },
      "请选择甲栋或乙栋",
    );
    expect(await h.send("查302租客电话")).toContain("请选择");
    const results = h.prompts
      .at(-1)
      ?.messages.filter((m) => m.role === "tool")
      .map((m) => JSON.parse(m.content));
    expect(results).toMatchObject([
      { status: "not_found" },
      { items: [{ id: ids[0] }, { id: ids[1] }] },
      { status: "needs_clarification" },
      { status: "needs_clarification" },
    ]);
    expect(JSON.stringify(results)).not.toContain(foreignSpace);
    expect(list).not.toHaveBeenCalled();
    expect(h.bills).not.toHaveBeenCalled();
    h.steps.push(
      { name: "list_contracts", input: { propertyId, spaceId: ids[1] } },
      {
        name: "get_contract_contacts",
        input: { contractNumber: h.contract.contractNumber, tenantName: "小林" },
      },
      "已查询电话",
    );
    expect(await h.send("第二个")).toContain("已查询电话");
    expect(list.mock.calls[0]?.[0].organizationId).toBe(testIds.organization);
    expect(list.mock.calls[0]?.[1].spaceId).toBe(ids[1]);
    expect(JSON.stringify(h.prompts.at(-1))).toContain("合成电话");
  } finally {
    await h.app.close();
  }
});

it("只有账单读取权限时模型不能调用预览或写操作", async () => {
  const h = await setup();
  try {
    h.role.permissions = ["rental_bills:read"];
    for (const name of ["preview_deposits", "preview_period_bill", "generate_bill"]) {
      h.steps.push({ name, input: {} });
      expect(await h.send("查账单")).toContain('"status":"failed"');
      expect(
        h.prompts
          .at(-1)
          ?.tools?.map((t) => t.function.name)
          .sort(),
      ).toEqual(["get_bill", "list_bills"]);
    }
    expect(h.bills).not.toHaveBeenCalled();
  } finally {
    await h.app.close();
  }
});

it.each(["会话失效", "切换组织"])("工具往返期间%s立即中止，后续读取不执行", async (change) => {
  const h = await setup();
  try {
    h.steps.push(
      { name: "list_contracts", input: {} },
      {
        name: "list_bills",
        input: {},
        beforeReply: () => {
          if (change === "会话失效") h.state.sessions.clear();
          else
            for (const session of h.state.sessions.values())
              session.currentOrganizationId = testIds.otherOrganization;
        },
      },
    );
    expect(await h.send("查合同和账单")).toContain('"status":"failed"');
    expect(h.prompts).toHaveLength(2);
    expect(h.bills).not.toHaveBeenCalled();
  } finally {
    await h.app.close();
  }
});

it("跨房产查可租房间，每页数量超限可修正，后续按候选房间查指定日期", async () => {
  const h = await setup();
  try {
    const { property: propertyId, childSpace: id } = rentalTestIds;
    const list = vi.spyOn(h.app.get(SpacesService), "listAvailable").mockResolvedValue({
      items: [
        {
          id,
          name: "302",
          code: null,
          type: "room",
          propertyId,
          propertyName: "甲公寓",
          path: [{ id, name: "302" }],
        },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
      asOf: "2026-12-03T08:00:00",
    });
    const check = vi
      .spyOn(h.app.get(ContractsService), "checkAvailability")
      .mockResolvedValue({ available: true, conflicts: [] });
    h.steps.push(
      { name: "list_available_spaces", input: { pageSize: 21 } },
      { name: "list_available_spaces", input: { type: "room", pageSize: 20 } },
      "甲公寓302空置",
    );
    expect(await h.send("帮我查看下有哪些房间可以出租")).toContain("甲公寓302空置");
    const prompt = h.prompts[0];
    expect(prompt?.tools?.map((t) => t.function.name)).toContain("list_available_spaces");
    expect(prompt?.messages[0]?.content).toContain("list_available_spaces");
    const results = h.prompts
      .at(-1)
      ?.messages.filter((m) => m.role === "tool")
      .map((m) => JSON.parse(m.content));
    expect(results).toMatchObject([
      {
        status: "invalid_input",
        errors: [{ field: "pageSize", message: expect.stringContaining("20") }],
      },
      { total: 1, items: [{ propertyName: "甲公寓", id }] },
    ]);
    expect(list).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ organizationId: testIds.organization }),
      expect.objectContaining({ page: 1, pageSize: 20, type: "room" }),
    );
    expect(check).not.toHaveBeenCalled();
    expect(h.rows.at(-1)?.requiredPermissions.sort()).toEqual([
      "rental_properties:read",
      "rental_spaces:read",
    ]);
    h.steps.push({ name: "check_availability", input: { propertyId, spaceId: id } }, "下月可租");
    await h.send("第一个下个月可以租吗");
    expect(check).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        spaceIds: [id],
        startDate: "2027-01-01T00:00:00",
        endDate: "2027-01-31T23:59:59",
      }),
    );
  } finally {
    await h.app.close();
  }
});

it("三个列表将空关键词当作不筛选，空间搜索接受启用与租赁状态", async () => {
  const h = await setup();
  try {
    const page = { items: [], total: 0, page: 1, pageSize: 20 };
    const properties = vi.spyOn(h.app.get(PropertiesService), "list").mockResolvedValue(page);
    const spaces = vi.spyOn(h.app.get(SpacesService), "search").mockResolvedValue(page);
    const filters = {
      propertyId: rentalTestIds.property,
      leaseStatus: "vacant",
      isEffectivelyActive: true,
    };
    h.steps.push(
      { name: "list_properties", input: { keyword: "", page: 1, pageSize: 20 } },
      { name: "list_contracts", input: { keyword: "   " } },
      { name: "list_bills", input: { keyword: "" } },
      { name: "search_spaces", input: filters },
      "完成",
    );
    expect(await h.send("查房产、合同、账单及空置空间")).toContain("完成");
    for (const mock of [properties, vi.mocked(h.app.get(ContractsService).list), h.bills]) {
      expect(mock).toHaveBeenCalledOnce();
      expect(mock.mock.calls[0]?.[1].keyword).toBeUndefined();
    }
    expect(spaces).toHaveBeenCalledWith(expect.anything(), expect.objectContaining(filters));
  } finally {
    await h.app.close();
  }
});
