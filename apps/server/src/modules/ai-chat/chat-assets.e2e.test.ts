import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { afterCommit, DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDb, AppDbTransaction } from "../../db/db.module.js";
import type { ContractReferenceService } from "../rental/contract-reference.service.js";
import { allowedAssets, assetValues } from "./asset-actions.js";
import { prepareAssets } from "./asset-preview.js";
import { assetTools } from "./asset-tools.js";
import type { ChatTaskService } from "./chat-task.service.js";
import { sendSchema } from "./dto/ai-chat.dto.js";
import { expandRooms, structure } from "./space-actions.js";

describe("租赁预览边界", () => {
  it("没有编辑权限不能移动，撤权后不再列出", () => {
    expect(allowedAssets({ isSuperAdmin: false, permissions: ["rental_spaces:create"] })).toEqual([
      "space.create",
      "space.batch",
      "space.rooms",
    ]);
  });
  it("租客变更必须选中唯一标识，不能按姓名提交或携带证件", () => {
    expect(() => assetValues("tenant.update", { name: "同名" })).toThrow();
    expect(() =>
      assetValues("tenant.create", { type: "individual", name: "甲", documentNumber: "secret" }),
    ).toThrow();
    expect(() =>
      assetValues("tenant.create", { type: "individual", name: "甲 123456789012345678" }),
    ).toThrow();
  });
  it("结构只复制层级和空间属性，拒绝环路", () => {
    const node = {
      id: "a",
      parentId: null,
      name: "楼",
      type: "building" as const,
      isRentable: false,
      code: null,
      sortOrder: 1,
      customTypeName: null,
      tenantId: "secret",
      contractId: "secret",
      bills: ["secret"],
      note: "secret",
    };
    expect(JSON.stringify(structure([node]))).not.toContain("secret");
    expect(() => structure([{ ...node, parentId: "a" }])).toThrow();
  });
  it("分楼层展开房号并限制总数", () => {
    expect(expandRooms({ firstFloor: 2, floors: 2, rooms: 2 }).map((n) => n.code)).toEqual([
      "2",
      "201",
      "202",
      "3",
      "301",
      "302",
    ]);
    expect(() => expandRooms({ firstFloor: 1, floors: 50, rooms: 50 })).toThrow();
  });
  it("编号交换可预览，拒绝重复目标", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    const items = [
      { id, code: "2" },
      { id: `${id.slice(0, -1)}2`, code: "1" },
    ];
    expect(assetValues("space.renumber", { items })).toEqual({ items });
    expect(() => assetValues("space.renumber", { items: [items[0], items[0]] })).toThrow();
  });
});

it("模型仅接收准备工具，不能提交或获取租客证件", async () => {
  const prepare = vi.fn().mockResolvedValue({ values: { phone: "private" } });
  const auth = {
    accessScope: "organization" as const,
    userId: randomUUID(),
    organizationId: randomUUID(),
    sessionId: randomUUID(),
    permissions: [],
    isSuperAdmin: true,
  };
  const tasks = { prepare } as unknown as ChatTaskService;
  const scope = { space: "organization" as const, conversationId: randomUUID() };
  const tools = assetTools(auth, scope, tasks);
  expect(tools.length).toBe(17);
  for (const tool of tools) {
    expect(tool.name).toMatch(/^prepare_/);
    expect(JSON.stringify(tool.inputSchema.toJSONSchema({ io: "input" }))).not.toContain(
      "documentNumber",
    );
  }
  expect(assetTools(auth, { ...scope, space: "personal" }, tasks)).toEqual([]);
  const tool = tools.find((t) => t.name === "prepare_tenant_create");
  expect(
    await tool?.prepare({ type: "individual", name: "甲", documentNumber: "private" }),
  ).toMatchObject({ status: "invalid_input" });
  expect(prepare).not.toHaveBeenCalled();
  const result = await tool?.prepare({ type: "individual", name: "甲" });
  expect(result).toMatchObject({ status: "pending" });
  expect(JSON.stringify(result)).not.toContain("private");
  expect(prepare).toHaveBeenCalledOnce();
});
it("证件号在聊天正文持久化之前拒绝", () => {
  const base = {
    space: "organization",
    conversationId: randomUUID(),
    clientRequestId: randomUUID(),
  };
  for (const text of ["证件号码：P1234567", "租客 12345678901234567X", "123456789012345"]) {
    expect(sendSchema.safeParse({ ...base, text }).success).toBe(false);
  }
  expect(sendSchema.safeParse({ ...base, text: "帮我查询101室" }).success).toBe(true);
});
it("外层失败时不触发子操作提交回调，不启动独立事务", async () => {
  const tx = {} as AppDbTransaction;
  const transaction = vi.fn(async (fn: (t: AppDbTransaction) => Promise<unknown>) => fn(tx));
  const db = new DatabaseTransactionService({ transaction } as unknown as AppDb);
  const callback = vi.fn();
  await expect(
    db.run(async (parent) => {
      await db.run(async (child) => {
        expect(child).toBe(parent);
        afterCommit(child, callback);
      }, parent);
      throw Error("凭证写入失败");
    }),
  ).rejects.toThrow("凭证写入失败");
  expect(transaction).toHaveBeenCalledOnce();
  expect(callback).not.toHaveBeenCalled();
  expect(() => db.run(async () => {}, tx)).toThrow();
});

function previewFixture(...rows: unknown[][]) {
  const auth = {
    accessScope: "organization" as const,
    userId: randomUUID(),
    organizationId: randomUUID(),
    sessionId: randomUUID(),
    permissions: [],
    isSuperAdmin: true,
  };
  const responses = [[{ id: auth.organizationId }], ...rows];
  const query = {
    select: () => {
      const result = Object.assign(Promise.resolve(responses.shift()), {
        from: () => result,
        where: () => result,
        for: () => result,
        limit: () => result,
      });
      return result;
    },
  };
  const assertSpaceCanDeactivate = vi.fn().mockRejectedValue(Error("仍有关联合同"));
  const refs = { assertSpaceCanDeactivate } as unknown as ContractReferenceService;
  return { auth, tx: query as unknown as AppDbTransaction, refs, assertSpaceCanDeactivate };
}
it("停用预览先检查关联合同", async () => {
  const id = randomUUID(),
    propertyId = randomUUID();
  const { auth, tx, refs, assertSpaceCanDeactivate } = previewFixture([
    { propertyId, isActive: true },
  ]);
  await expect(
    prepareAssets(tx, auth, "space.status", { id, isActive: false }, refs),
  ).rejects.toThrow("仍有关联合同");
  expect(assertSpaceCanDeactivate).toHaveBeenCalledWith(auth.organizationId, propertyId, id, tx);
});
it("移动预览拒绝后代环路和目标同级冲突", async () => {
  const id = randomUUID(),
    parentId = randomUUID();
  const space = { propertyId: randomUUID(), code: "101", name: "101室", parentId: null };
  const input = { id, parentId, sortOrder: 1 };
  const loop = previewFixture([space], [{ parentId: id }]);
  await expect(prepareAssets(loop.tx, loop.auth, "space.move", input, loop.refs)).rejects.toThrow(
    "环路",
  );
  const duplicate = previewFixture([space], [{ parentId: null }], [{ id: randomUUID() }]);
  await expect(
    prepareAssets(duplicate.tx, duplicate.auth, "space.move", input, duplicate.refs),
  ).rejects.toThrow("已占用");
});
