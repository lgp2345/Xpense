import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { useStore } from "zustand";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { billingIdentity, billingKey } from "@/services/ai-billing-query";
import type { CapMember } from "@/services/ai-billing-types";
import { BillingForm, integer, noteField, reason, remark } from "../billing-form";
import { BillingTable } from "../billing-list";
import { type ServiceProps, SubscriptionForm } from "./subscription-form";

type Action = "purchase" | "pause" | "resume" | "adjust" | "cap";
export function ServiceActions({ row, session }: Omit<ServiceProps, "onClose">) {
  const [action, setAction] = useState<Action>();
  const props = { row, session, onClose: () => setAction(undefined) };
  const active = row.status === "active" || row.status === "paused";
  const toggle = row.status === "paused" ? "resume" : "pause";
  const base = { organizationId: row.organizationId, expectedVersion: row.version };
  return (
    <div className="flex flex-wrap gap-1">
      <Button size="sm" variant="outline" onClick={() => setAction("purchase")}>
        {row.status === "unopened" ? "开通" : "续费"}
      </Button>
      {active && (
        <>
          <Button size="sm" variant="outline" onClick={() => setAction("adjust")}>
            调整额度
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAction(toggle)}>
            {toggle === "pause" ? "暂停" : "恢复"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAction("cap")}>
            个人上限
          </Button>
        </>
      )}
      <a
        className="inline-flex items-center px-2 text-sm text-primary hover:underline"
        href={`/platform/ai/usage?scope=organization&organizationId=${encodeURIComponent(row.organizationId)}`}
      >
        查看用量
      </a>
      {action === "purchase" && <SubscriptionForm {...props} />}
      {action === "cap" && <MemberCaps {...props} />}
      {action === "adjust" && (
        <BillingForm
          {...props}
          title="调整组织额度"
          description={`${row.organizationName} · 已用额度保留，当前合约期满后以新约为准。`}
          initial={{ monthTokens: row.monthTokens ?? "", timing: "immediate", remark: "" }}
          action="service"
          schema={z.object({
            monthTokens: integer,
            timing: z.enum(["immediate", "current", "next"]),
            remark,
          })}
          fields={[
            { name: "monthTokens", label: "月额度（Token）", type: "integer" },
            {
              name: "timing",
              label: "生效方式",
              options: { immediate: "立即生效", current: "仅本期", next: "下期生效" },
            },
            noteField,
          ]}
          submit={(data, requestId) => session.aiBillingApi.adjust({ ...base, ...data, requestId })}
        />
      )}
      {(action === "pause" || action === "resume") && (
        <BillingForm
          {...props}
          title={action === "pause" ? "暂停服务" : "恢复服务"}
          description={`${row.organizationName} · 暂停期间仍按原账期计时，恢复时沿用当期剩余额度。`}
          initial={{ reason: "" }}
          action="service"
          schema={z.object({ reason: action === "pause" ? reason : remark })}
          fields={[{ name: "reason", label: action === "pause" ? "暂停原因" : "备注（选填）" }]}
          submit={(data, requestId) =>
            session.aiBillingApi[action]({ ...base, ...data, requestId })
          }
        />
      )}
    </div>
  );
}
function MemberCaps({ row, session, onClose }: ServiceProps) {
  const [member, setMember] = useState<CapMember>();
  const [page, setPage] = useState(1);
  const identity = useStore(session.authStore, billingIdentity);
  const filters = { organizationId: row.organizationId, memberPage: page, memberPageSize: 20 };
  const query = useQuery({
    queryKey: billingKey({ space: "platform", identity }, "subscription", filters),
    queryFn: ({ signal }) => session.aiBillingApi.subscription(filters, signal),
  });
  const members = query.data?.members;
  if (member && query.data)
    return (
      <BillingForm
        session={session}
        onClose={onClose}
        title="设置平台个人上限"
        description={`${row.organizationName} · ${member.username}。留空取消上限，保留组织原有设置。`}
        action="service"
        initial={{ limit: member.platformCap ?? "", remark: "" }}
        fields={[{ name: "limit", label: "上限（Token）", type: "integer" }, noteField]}
        schema={z.object({ limit: z.union([integer, z.literal("")]), remark })}
        submit={(data, requestId) =>
          session.aiBillingApi.memberCap({
            ...data,
            limit: data.limit || null,
            organizationId: row.organizationId,
            userId: member.userId,
            expectedVersion: query.data.version,
            requestId,
          })
        }
      />
    );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-auto">
        <DialogTitle>平台个人上限</DialogTitle>
        <DialogDescription>{row.organizationName} · 选择要调整的成员。</DialogDescription>
        {query.isError ? (
          <p role="alert">
            加载失败{" "}
            <Button variant="link" onClick={() => void query.refetch()}>
              重试
            </Button>
          </p>
        ) : !members ? (
          <p role="status">加载中…</p>
        ) : members.items.length ? (
          <>
            <BillingTable
              rows={members.items}
              columns={[
                ["成员", (r) => r.username],
                ["平台上限", (r) => r.platformCap ?? "未设"],
                [
                  "操作",
                  (r) => (
                    <Button variant="outline" size="sm" onClick={() => setMember(r)}>
                      设置
                    </Button>
                  ),
                ],
              ]}
            />
            <Pagination page={page} pageSize={20} total={members.total} onPageChange={setPage} />
          </>
        ) : (
          <p>暂无成员</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
