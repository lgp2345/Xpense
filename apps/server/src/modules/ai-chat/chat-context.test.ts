import { expect, it } from "vitest";
import { selectChatContext } from "./chat-context.js";

it("uses complete turns with the latest retry and the current question once", () => {
  const history = [
    { role: "user", content: "旧", status: "completed" },
    { role: "assistant", content: "片段", status: "failed" },
    { role: "assistant", content: "完成", status: "completed" },
  ] as const;
  expect(
    selectChatContext(
      history.map((row) => ({ ...row, ...plain })),
      "新",
      reader,
    ).messages,
  ).toEqual([
    { role: "user", content: "旧" },
    { role: "assistant", content: "完成" },
    { role: "user", content: "新" },
  ]);
});

const plain = { requiredPermissions: [], containsContact: false, selection: null };
const reader = { isSuperAdmin: false, permissions: ["rental_contracts:read" as const] };

it("只继承实际送入模型的完整问答权限，并按最后一轮决定候选", () => {
  const question = {
    ...plain,
    role: "user" as const,
    status: "completed" as const,
    content: "查询",
  };
  const reply = { ...question, role: "assistant" as const };
  const contract = {
    ...reply,
    content: "到期日",
    requiredPermissions: ["rental_contracts:read" as const],
    selection: { room: "302" },
  };
  const rows = [
    question,
    { ...reply, content: "长".repeat(12000), requiredPermissions: ["rental_spaces:read" as const] },
    question,
    { ...reply, content: "旧金额", requiredPermissions: ["rental_bills:read" as const] },
    question,
    { ...contract, containsContact: true, content: "旧电话" },
    question,
    contract,
  ];
  const context = selectChatContext(rows, "继续", {
    ...reader,
    permissions: [...reader.permissions, "rental_spaces:read"],
  });
  expect(context.messages.map((row) => row.content)).toEqual(["查询", "到期日", "继续"]);
  expect(context.access).toEqual({
    requiredPermissions: ["rental_contracts:read"],
    containsContact: false,
  });
  expect(context.selection).toEqual(contract.selection);
  expect(
    selectChatContext(rows, "继续", { isSuperAdmin: false, permissions: [] }).selection,
  ).toBeNull();
  expect(
    selectChatContext([...rows, question, { ...contract, containsContact: true }], "继续", reader)
      .selection,
  ).toBeNull();
});

it("明确追问联系方式时只继承可见目标与权限，重新查询且不复用旧正文", () => {
  const selection = {
    pendingContactAuthorization: {
      fields: [],
      candidates: [{ contractNumber: "C-1", tenantName: "甲" }],
    },
  };
  const rows = [
    { ...plain, role: "user", status: "completed", content: "查询电话" },
    {
      ...plain,
      role: "assistant",
      status: "completed",
      content: "旧电话",
      containsContact: true,
      requiredPermissions: ["rental_contracts:read"],
      selection,
    },
  ] as const;
  const history = rows.map((row) => ({
    ...row,
    requiredPermissions: [...row.requiredPermissions],
  }));
  const result = selectChatContext(history, "他的邮箱呢", reader);
  expect(result.messages).toEqual([{ role: "user", content: "他的邮箱呢" }]);
  expect(result.selection).toEqual(selection);
  expect(result.access).toEqual({
    requiredPermissions: ["rental_contracts:read"],
    containsContact: false,
  });
  expect(selectChatContext(history, "继续", reader).selection).toBeNull();
  expect(
    selectChatContext(history, "他的邮箱呢", { ...reader, permissions: [] }).selection,
  ).toBeNull();
});
