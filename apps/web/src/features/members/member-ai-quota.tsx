import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { QuotaForm } from "@/features/ai-billing/quota-form";
import { billingIdentity, billingKey } from "@/services/ai-billing-query";
import type { WebSessionDependency } from "@/services/web-session";

export function MemberAiQuota({
  session,
  userId,
}: {
  session: WebSessionDependency;
  userId: string;
}) {
  const [open, setOpen] = useState(false);
  const identity = useStore(session.authStore, billingIdentity);
  const query = useQuery({
    queryKey: billingKey({ identity, space: "organization" }, "targets", { userId }),
    enabled: open,
    staleTime: 0,
    queryFn: ({ signal }) =>
      session.aiBillingApi.targets({ userId, action: "update", page: 1, pageSize: 1 }, signal),
  });
  const target = query.data?.items.find((row) => row.userId === userId);
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          if (open) void query.refetch();
          else setOpen(true);
        }}
      >
        AI 额度
      </Button>
      {open &&
        (query.isFetching ? (
          <span role="status">正在加载…</span>
        ) : query.isError ? (
          <span role="alert">加载失败，请重试</span>
        ) : target?.periodId ? (
          <QuotaForm session={session} targets={[target]} onClose={() => setOpen(false)} />
        ) : (
          <span>暂无可调整账期</span>
        ))}
    </>
  );
}
