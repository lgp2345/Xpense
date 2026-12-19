import { HttpException } from "@nestjs/common";
import { type ChatAssetAction, rentalTenantTypes } from "@xpense/shared";
import { z } from "zod";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { allowedAssets, assetSchemas } from "./asset-actions.js";
import type { DraftScope } from "./chat-draft-tools.js";
import type { ChatTaskService } from "./chat-task.service.js";

const tenant = z.strictObject({
  type: z.enum(rentalTenantTypes),
  name: z.string(),
  primaryContactName: z.string().optional(),
  primaryContactPhone: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
});
function modelSchema(action: ChatAssetAction) {
  if (action === "tenant.create") return tenant;
  if (action === "tenant.update") return tenant.partial().extend({ id: z.uuid() });
  return assetSchemas[action];
}
export function assetTools(
  auth: SessionAuthContext,
  scope: DraftScope | undefined,
  tasks: ChatTaskService,
) {
  if (scope?.space !== "organization" || auth.accessScope !== "organization") return [];
  return allowedAssets(auth).map((action) => ({
    name: `prepare_${action.replace(".", "_")}`,
    description:
      "仅按用户明确要求准备 " +
      action +
      " 的预览，不能执行。重名先让用户选择，禁止猜测标识。证件信息在业务表单维护。",
    inputSchema: modelSchema(action),
    async prepare(input: unknown) {
      try {
        const values = modelSchema(action).parse(input);
        await tasks.prepare({ ...scope, action, values }, auth, "inferred");
        return { status: "pending", message: "请核对预览并点击确认，尚未执行。" };
      } catch (error) {
        if (
          error instanceof z.ZodError ||
          (error instanceof HttpException && error.getStatus() < 500)
        )
          return {
            status: "invalid_input",
            message: "请检查所选对象、关联限制及必填字段，不要自动重试。",
          };
        throw error;
      }
    },
  }));
}
