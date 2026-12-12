import { HttpException } from "@nestjs/common";
import type { ChatSpace } from "@xpense/shared";
import { z } from "zod";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import {
  personalCategorySchema,
  personalDateSchema,
} from "../personal-bookkeeping/dto/personal-entry.dto.js";
import { adjustmentSchema } from "./chat-amount-target.js";
import type { ChatTaskService } from "./chat-task.service.js";

const values = z
  .strictObject({
    id: z.uuid(),
    amountMinor: z.int().positive(),
    originalEntryId: z.uuid(),
    kind: z.enum(["expense", "income", "refund"]),
    occurredOn: personalDateSchema,
    categoryKey: personalCategorySchema,
    note: z.string().max(500),
    adjustment: adjustmentSchema,
  })
  .partial();
const prepare = z.strictObject({
  action: z.enum(["entry.create", "entry.update", "entry.delete"]),
  values,
});
const edit = z.strictObject({ id: z.uuid(), revision: z.int().positive(), values });
export type DraftScope = { conversationId: string; space: ChatSpace };
export function draftTools(tasks: ChatTaskService, scope: DraftScope) {
  const definitions = [
    {
      name: "prepare_entry",
      description:
        "仅创建本人账本预览。明确要记账才调用。金额为整数分，修改及删除先查流水并确认唯一对象，退款指定原支出。调整金额 delta 为分，percent 为增减百分数，factor 为倍数。",
      inputSchema: prepare,
    },
    {
      name: "list_entry_drafts",
      description: "查询当前会话尚未完成的个人流水草稿和版本。多个候选须请用户选择。",
      inputSchema: z.strictObject({}),
    },
    {
      name: "edit_entry_draft",
      description: "按已选预览的任务标识和版本补充或修改明确字段，不执行写入。",
      inputSchema: edit,
    },
  ];
  return {
    definitions,
    async execute(auth: SessionAuthContext, name: string, input: unknown) {
      try {
        if (name === "prepare_entry") {
          const data = prepare.parse(input);
          return await tasks.prepare({ ...scope, ...data }, auth, "inferred");
        }
        const drafts = (await tasks.list(auth)).filter(
          (t) =>
            t.conversationId === scope.conversationId &&
            t.action.startsWith("entry.") &&
            (t.status === "draft" || t.status === "pending"),
        );
        if (name === "list_entry_drafts") {
          z.strictObject({}).parse(input);
          return drafts.map(({ id, action, status, revision, values }) => ({
            id,
            action,
            status,
            revision,
            kind: values.kind,
            amountMinor: values.amountMinor,
            occurredOn: values.occurredOn,
          }));
        }
        const patch = edit.parse(input);
        if (!drafts.some((t) => t.id === patch.id && t.revision === patch.revision))
          return { status: "conflict" };
        return await tasks.updateDraft(auth, patch);
      } catch (e) {
        if (e instanceof z.ZodError || (e instanceof HttpException && e.getStatus() < 500))
          return { status: "invalid_input", message: "请重新核对流水、版本和必填字段。" };
        throw e;
      }
    },
  };
}
