import { z } from "zod";
import type { ActionResult, ModelCall } from "@/services/ai-billing-types";
import type { WebSessionDependency } from "@/services/web-session";
import { BillingForm, reason } from "../billing-form";

const evidence = z
  .string()
  .regex(/^\d{0,18}$/, "请填写不超过 18 位的非负整数")
  .transform((v) => v || undefined)
  .optional();
const schema = z.object({
  reason: reason.max(500, "最多 500 字"),
  inputTokens: evidence,
  outputTokens: evidence,
  cacheHitTokens: evidence,
});
export function CostActionDialog({
  session,
  rows,
  kind,
  onClose,
  onDone,
}: {
  session: WebSessionDependency;
  rows: ModelCall[];
  kind: "close" | "recalculate";
  onClose: () => void;
  onDone: (data: ActionResult) => void;
}) {
  const close = kind === "close",
    single = !close && rows.length === 1;
  return (
    <BillingForm
      title={close ? "人工结案" : "补算成本"}
      session={session}
      action="cost"
      onClose={onClose}
      description={`已选择 ${rows.length} 条。${close ? "结案后保留已确认用量，成本留空，不能再次补算。不会立即清理明细。" : "按调用时刻匹配价格。仅依据供应商凭据补全缺失字段，未知请留空。"}`}
      initial={{ reason: "" }}
      schema={schema}
      fields={[
        { name: "reason", label: "原因" },
        ...(single
          ? [
              { name: "inputTokens", label: "输入 Token" },
              { name: "outputTokens", label: "输出 Token" },
              { name: "cacheHitTokens", label: "缓存命中 Token" },
            ].map((field) => ({ ...field, type: "integer" as const }))
          : []),
      ]}
      submit={async ({ reason, ...extra }, requestId) => {
        const items = rows.map(({ id, version }) => ({ id, version, ...(single ? extra : {}) }));
        onDone(await session.aiBillingApi[kind]({ items, reason, requestId }));
      }}
    />
  );
}
