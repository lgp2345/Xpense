import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useEffect } from "react";
import type { AiBillingApi } from "@/services/ai-billing-api";
import { type BillingQueryScope, billingKey, refreshBilling } from "@/services/ai-billing-query";
import type { MyUsage } from "@/services/ai-billing-types";
import { notice } from "./usage-format";

type State = {
  blocked?: string;
  banner?: string;
  hint?: string;
  api?: AiBillingApi;
  scope?: BillingQueryScope;
  summary?: MyUsage;
  refresh?: () => void;
};
export const Entitlement = createContext<State>({});

export function serviceMessage(summary: MyUsage) {
  const hint = notice(summary);
  const blocked = summary.status === "active" ? undefined : hint;
  const banner = blocked ?? ((summary.daysRemaining ?? 8) <= 3 ? hint : undefined);
  return { blocked, banner, hint };
}

export function useChatEntitlement(scope: BillingQueryScope, api?: AiBillingApi): State {
  const client = useQueryClient();
  const result = useQuery({
    queryKey: billingKey(scope, "me"),
    queryFn: api ? ({ signal }) => api.me({ scope: scope.space }, signal) : undefined,
    enabled: !!api,
    staleTime: 0,
    refetchInterval: 60_000,
    refetchOnWindowFocus: "always",
  });
  const { refetch } = result;
  const at = result.data?.resetAt;
  const upcoming = at && Date.parse(at) - result.dataUpdatedAt <= 60_000 ? at : undefined;
  useEffect(() => {
    if (!api) return;
    const refresh = () => void refetch();
    window.addEventListener("focus", refresh);
    const delay = upcoming ? Date.parse(upcoming) - Date.now() : 0;
    const timer = delay > 0 && delay <= 60_000 ? setTimeout(refresh, delay + 100) : undefined;
    return () => {
      window.removeEventListener("focus", refresh);
      clearTimeout(timer);
    };
  }, [api, refetch, upcoming]);
  if (!api) return {};
  const refresh = () => void refreshBilling(client, scope.identity, "chat");
  if (!result.data) {
    const blocked = result.isError ? "服务状态加载失败" : "正在检查 AI 服务";
    return { blocked, banner: blocked, refresh: result.isError ? () => void refetch() : undefined };
  }
  return { ...serviceMessage(result.data), scope, summary: result.data, api, refresh };
}
