import { z } from "zod";

/** AI 管理操作的幂等请求号，按操作者、范围及动作去重。 */
export const aiCommandSchema = z.strictObject({
  requestId: z.string().trim().min(1).max(128),
});

export type AiCommandDto = z.output<typeof aiCommandSchema>;

/** 修改已有配置或记录时提交读取到的版本，首次配置可用零版本。 */
export const aiVersionedCommandSchema = aiCommandSchema.extend({
  expectedVersion: z.int().nonnegative(),
});

export type AiVersionedCommandDto = z.output<typeof aiVersionedCommandSchema>;
