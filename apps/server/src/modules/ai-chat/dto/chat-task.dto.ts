import { chatAssetActions, chatBusinessActions, chatSpaces } from "@xpense/shared";
import { z } from "zod";

/** 仅接受任务来源和待校验参数，不接收所有者、风险或授权状态。 */
export const prepareSchema = z.strictObject({
  space: z.enum(chatSpaces),
  conversationId: z.uuid(),
  action: z.enum([
    ...chatAssetActions,
    ...chatBusinessActions,
    "entry.create",
    "entry.update",
    "entry.delete",
    "contract.create",
  ]),
  values: z.record(z.string(), z.unknown()),
});
/** 按任务标识查询本人预览。 */
export const taskIdSchema = z.strictObject({ id: z.uuid() });
/** 每次编辑必须基于已查看的版本。 */
export const patchSchema = taskIdSchema.extend({
  revision: z.int().positive(),
  values: z.record(z.string(), z.unknown()),
});
export type PrepareInput = z.output<typeof prepareSchema>;
export type TaskPatch = z.output<typeof patchSchema>;
export type TaskId = z.output<typeof taskIdSchema>;

/** 单项确认仅允许提交已勾选的任务、对应版本和请求标识，参数由服务端预览提供。 */
export const confirmTaskSchema = taskIdSchema.extend({
  revision: z.int().positive(),
  requestId: z.uuid(),
  selected: z.array(z.uuid()).length(1),
});
export type ConfirmTaskDto = z.output<typeof confirmTaskSchema>;
