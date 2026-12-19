import { chatSpaces } from "@xpense/shared";
import { z } from "zod";

/** 会话列表和历史记录使用服务端认证身份确定具体空间。 */
const space = z.enum(chatSpaces);
const pageSize = z.coerce.number().int().min(1).max(100).default(30);
export const listSchema = z.strictObject({
  space,
  pageSize,
  page: z.coerce.number().int().min(1).max(1000000).default(1),
});
export const createSchema = z.strictObject({ space, clientConversationId: z.uuid() });
export const historySchema = z.strictObject({
  space,
  conversationId: z.uuid(),
  pageSize,
  beforeSequence: z.coerce.number().int().positive().optional(),
});
export type ListDto = z.output<typeof listSchema>;
export type CreateDto = z.output<typeof createSchema>;
export type HistoryDto = z.output<typeof historySchema>;

/** 仅声明协议版本 2 的客户端可接收结构化分块。普通提问和重试互斥，客户端请求标识用于同一轮的幂等重放。 */
const sendBase = {
  protocolVersion: z.literal(2).optional(),
  space,
  conversationId: z.uuid(),
  clientRequestId: z.uuid(),
};
export const sendSchema = z.union([
  z.strictObject({
    ...sendBase,
    text: z
      .string()
      .trim()
      .min(1)
      .max(8000)
      .refine(
        (text) =>
          !/(?:^|[^0-9])(?:[0-9]{17}[0-9Xx]|[0-9]{15})(?![0-9])|(?:身份证|证件号|护照号)[码号：:\s]*[A-Za-z0-9]{6}/.test(
            text,
          ),
        "请在租客表单中填写证件信息",
      ),
    reference: z
      .strictObject({ snapshotId: z.uuid(), ordinal: z.int().min(1).max(500) })
      .optional(),
  }),
  z.strictObject({ ...sendBase, protocolVersion: z.literal(2), regenerateMessageId: z.uuid() }),
  z.strictObject({ ...sendBase, retryMessageId: z.uuid() }),
]);
export type SendDto = z.output<typeof sendSchema>;

/** 历史查询仅允许在指定会话内按原顺序分页。 */
export const snapshotPageSchema = listSchema.extend({
  conversationId: z.uuid(),
  snapshotId: z.uuid(),
});
export type SnapshotPageDto = z.output<typeof snapshotPageSchema>;

/** 主动停止只接受原会话与本轮请求标识。 */
export const stopSchema = z.strictObject({
  space,
  conversationId: z.uuid(),
  clientRequestId: z.uuid(),
});
export type StopDto = z.output<typeof stopSchema>;
