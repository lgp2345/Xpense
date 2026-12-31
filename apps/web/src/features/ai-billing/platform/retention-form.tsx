import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { billingIdentity, billingKey } from "@/services/ai-billing-query";
import type { WebSessionDependency } from "@/services/web-session";
import { BillingForm } from "../billing-form";
import { months } from "./money";
export function RetentionForm({
  session,
  onClose,
}: {
  session: WebSessionDependency;
  onClose: () => void;
}) {
  const identity = useStore(session.authStore, billingIdentity);
  const query = useQuery({
    queryKey: billingKey({ identity, space: "platform" }, "retention"),
    queryFn: ({ signal }) => session.aiBillingApi.retention({}, signal),
    refetchOnWindowFocus: false,
  });
  const data = query.data;
  if (!data)
    return (
      <div role="status">
        {query.isError ? "读取保留期限失败" : "正在读取保留期限…"}
        <Button variant="outline" onClick={onClose}>
          关闭
        </Button>
      </div>
    );
  return (
    <BillingForm
      session={session}
      title="设置明细保留期限"
      action="retention"
      description="影响平台和全部组织。缩短期限后，后续清理任务将处理到期且已汇总的明细。保存不会立即删除，汇总永久保留。"
      onClose={onClose}
      initial={{ months: String(data.months) }}
      fields={[{ name: "months", label: "保留月数（1 至 120）", type: "integer" }]}
      schema={z.object({ months })}
      submit={(values, requestId) =>
        session.aiBillingApi.updateRetention({
          ...values,
          requestId,
          expectedVersion: data.version,
        })
      }
    />
  );
}
