import { HttpException } from "@nestjs/common";
import {
  type ChatBusinessAction,
  type ChatTaskAction,
  chatBusinessActions,
  type PermissionKey,
} from "@xpense/shared";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { changeContractPartiesSchema } from "../rental/dto/change-contract-parties.dto.js";
import {
  cancelContractSchema,
  confirmContractSchema,
  deleteContractSchema,
  renewContractSchema,
  revokeContractTerminationSchema,
} from "../rental/dto/contract-action.dto.js";
import { createContractSchema } from "../rental/dto/create-contract.dto.js";
import { previewRentalSettlementSchema } from "../rental/dto/rental-settlements.dto.js";
import { terminateContractSchema } from "../rental/dto/terminate-contract.dto.js";
import { updateContractSchema } from "../rental/dto/update-contract.dto.js";
import { billPermissions, billSchemas } from "./bill-actions.js";
import { cashPermissions, cashSchemas } from "./cash-actions.js";
import type { DraftScope } from "./chat-draft-tools.js";
import type { ChatTaskService } from "./chat-task.service.js";
export const businessSchemas = {
  ...billSchemas,
  ...cashSchemas,
  "contract.draft": createContractSchema,
  "contract.update": updateContractSchema,
  "contract.parties": changeContractPartiesSchema,
  "contract.terminate": terminateContractSchema,
  "contract.confirm": confirmContractSchema,
  "contract.cancel": cancelContractSchema,
  "contract.renew": renewContractSchema,
  "contract.revoke": revokeContractTerminationSchema,
  "contract.delete": deleteContractSchema,
  "settlement.confirm": previewRentalSettlementSchema,
};
export function isBusiness(action: ChatTaskAction): action is ChatBusinessAction {
  return Object.hasOwn(businessSchemas, action);
}
const update: PermissionKey[] = ["rental_contracts:read", "rental_contracts:update"];
const required: Record<ChatBusinessAction, PermissionKey[]> = {
  ...billPermissions,
  ...cashPermissions,
  "contract.draft": ["rental_contracts:create", "rental_contracts:read"],
  "contract.update": update,
  "contract.parties": update,
  "contract.terminate": update,
  "contract.confirm": update,
  "contract.cancel": update,
  "contract.renew": update,
  "contract.revoke": update,
  "contract.delete": ["rental_contracts:read", "rental_contracts:delete"],
  "settlement.confirm": [
    "rental_contracts:read",
    "rental_bills:read",
    "rental_settlements:confirm",
  ],
};
export function allowedBusiness(auth: { isSuperAdmin: boolean; permissions: PermissionKey[] }) {
  return chatBusinessActions.filter(
    (k) => auth.isSuperAdmin || required[k].every((p) => auth.permissions.includes(p)),
  );
}

export function businessTools(
  auth: SessionAuthContext,
  scope: DraftScope | undefined,
  tasks: ChatTaskService,
) {
  if (scope?.space !== "organization" || auth.accessScope !== "organization") return [];
  return allowedBusiness(auth).map((action) => ({
    name: `prepare_${action.replace(".", "_")}`,
    description: `仅准备 ${action} 预览。新增和续租只建草稿，签约、终止、结算、退款均需用户分别明确要求并单独确认。金额为整数分。收款每笔单独预览，必须由用户指定实收金额。押金和退款仅按领域全额办理，用户要求部分退款时不得调用。禁止猜测对象、读数或金额。`,
    inputSchema: businessSchemas[action],
    async prepare(input: unknown) {
      const parsed = businessSchemas[action].safeParse(input);
      if (!parsed.success) return { status: "invalid_input" };
      try {
        await tasks.prepare({ ...scope, action, values: parsed.data }, auth, "inferred");
        return { status: "pending", message: "请用户核对后点击确认，尚未执行。" };
      } catch (error) {
        if (error instanceof HttpException && error.getStatus() < 500)
          return {
            status: "invalid_input",
            message: error.message.startsWith("租期冲突")
              ? "租期冲突，请调整日期或更换空间。"
              : "请核对当前状态与必填项，勿自动重试。",
          };
        throw error;
      }
    },
  }));
}
