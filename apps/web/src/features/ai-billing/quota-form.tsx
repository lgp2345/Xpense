import { useState } from "react";
import { z } from "zod";
import type { Preview, Quota, Target } from "@/services/ai-billing-types";
import type { WebSessionDependency } from "@/services/web-session";
import { BillingForm, integer, noteField, remark } from "./billing-form";
import { QuotaPreviewDialog } from "./quota-preview-dialog";

export type QuotaFormProps = {
  session: WebSessionDependency;
  targets: (Target | Quota)[];
  batch?: boolean;
  onClose: () => void;
  onDone?: () => void;
};
export function QuotaForm({ session, targets, batch, onClose, onDone }: QuotaFormProps) {
  const [preview, setPreview] = useState<Preview>();
  const first = targets[0];
  if (!first) return null;
  const config = !batch && "platformCap" in first ? first : undefined;
  const schema = z
    .object({
      duration: z.enum(["longTerm", "temporary"]),
      limit: z.union([integer, z.literal("")]),
      keepTemporary: z.enum(["yes", "no"]),
      remark,
    })
    .superRefine(({ limit }, ctx) => {
      const cap = config?.platformCap;
      if (cap && limit && /^\d+$/.test(limit) && BigInt(limit) > BigInt(cap))
        ctx.addIssue({ code: "custom", path: ["limit"], message: `不得超过平台上限 ${cap}` });
    });
  if (preview)
    return (
      <QuotaPreviewDialog preview={preview} session={session} onDone={onDone} onClose={onClose} />
    );
  return (
    <BillingForm
      session={session}
      title={batch ? `批量调整 ${targets.length} 位成员` : `设置 ${first.username} 的额度`}
      description={`留空可取消相应额度，0 表示额度为零。调整不会重置用量。${config ? `平台上限 ${config.platformCap ?? "未设置"}，长期 ${config.longTerm ?? "未设置"}，本期 ${config.temporary ?? "未设置"}，已用 ${config.used}。` : ""}`}
      action="quota"
      onClose={onClose}
      direct={batch}
      label={batch ? "预览调整" : "核对调整"}
      initial={{
        duration: "longTerm",
        limit: config?.longTerm ?? "",
        keepTemporary: "yes",
        remark: "",
      }}
      schema={schema}
      fields={(draft) => [
        {
          name: "duration",
          label: "有效期",
          options: { longTerm: "长期有效", temporary: "仅本期" },
        },
        { name: "limit", label: "额度（Token）", type: "integer" },
        ...(draft.duration === "longTerm"
          ? [{ name: "keepTemporary", label: "保留本期临时额度", type: "check" as const }]
          : []),
        noteField,
      ]}
      submit={async (data, requestId) => {
        const input = {
          duration: data.duration,
          limit: data.limit || null,
          ...(data.duration === "longTerm" ? { keepTemporary: data.keepTemporary === "yes" } : {}),
          ...(data.remark ? { remark: data.remark } : {}),
        };
        if (batch) {
          setPreview(
            await session.aiBillingApi.preview({ ...input, userIds: targets.map((t) => t.userId) }),
          );
          return;
        }
        if (!first.periodId) throw Error("无可用账期");
        await session.aiBillingApi.updateQuota({
          ...input,
          userId: first.userId,
          expectedVersion: first.version,
          periodId: first.periodId,
          requestId,
        });
        onDone?.();
      }}
    />
  );
}
