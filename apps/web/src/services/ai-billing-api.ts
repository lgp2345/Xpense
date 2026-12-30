import type { AiServiceStatus, ChatSpace } from "@xpense/shared";
import type {
  ActionBatch,
  ActionResult,
  BatchResult,
  CallFilters,
  CapMember,
  ConversationUsage,
  ModelCall,
  MyUsage,
  Overview,
  Page,
  PageQuery,
  Payment,
  PaymentChange,
  Period,
  Pool,
  Preview,
  Price,
  PriceInput,
  Purchase,
  Quota,
  QuotaChange,
  Report,
  ReportFilters,
  ServiceChange,
  Subscription,
  Target,
  UsageDetail,
  UsageFilters,
  UsageRow,
  Versioned,
} from "./ai-billing-types";
import type { ApiClient } from "./api-client";

type Search = PageQuery & { keyword?: string };
type MyScope = { scope: ChatSpace };
type SubscriptionQuery = Search & {
  organizationId?: string;
  organizationIds?: string;
  status?: AiServiceStatus;
};
type QuotaUpdate = QuotaChange & Versioned & { userId: string; periodId: string };
type ServiceDetail = {
  organizationId: string;
  memberPage?: number;
  memberPageSize?: number;
  keyword?: string;
};

export function createAiBillingApi(client: ApiClient) {
  function get<T, Q extends object>(path: string) {
    return (query: Q, signal: AbortSignal) => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query))
        if (value !== undefined && value !== "") params.set(key, String(value));
      return client.get<T>(params.size ? `${path}?${params}` : path, { signal });
    };
  }
  function post<Q, T = unknown>(path: string) {
    return (body: Q) => client.post<T>(path, body);
  }
  const services = "/platform/ai-subscriptions",
    payments = "/platform/ai-payments";
  return {
    me: get<MyUsage, MyScope & { periodId?: string }>("/ai-usage/me"),
    periods: get<Page<Period>, MyScope & PageQuery>("/ai-usage/me/periods/list"),
    conversations: get<Page<ConversationUsage>, MyScope & PageQuery & { periodId: string }>(
      "/ai-usage/me/conversations/list",
    ),
    usage: get<Page<UsageRow> & { summary: Pool; timezone: string }, UsageFilters>(
      "/ai-usage/list",
    ),
    usageDetails: get<Page<UsageDetail> & { timezone: string }, UsageFilters>(
      "/ai-usage/details/list",
    ),
    quotas: get<Page<Quota>, Search>("/ai-quotas/list"),
    targets: get<Page<Target>, Search & { action: "update" | "batch_update"; userId?: string }>(
      "/ai-quotas/targets/list",
    ),
    updateQuota: post<QuotaUpdate>("/ai-quotas/update"),
    preview: post<QuotaChange & { userIds: string[] }, Preview>("/ai-quotas/batch-preview"),
    batchUpdate: post<{ requestId: string; previewId: string }, BatchResult>(
      "/ai-quotas/batch-update",
    ),
    subscriptions: get<Page<Subscription>, SubscriptionQuery>(`${services}/list`),
    subscription: get<Subscription & { members: Page<CapMember> }, ServiceDetail>(
      `${services}/detail`,
    ),
    purchase: (input: Purchase) =>
      client.post(services + (input.mode === "open" ? "/create" : "/renew"), input),
    pause: post<ServiceChange>(`${services}/pause`),
    resume: post<ServiceChange>(`${services}/resume`),
    adjust: post<
      ServiceChange & {
        monthTokens: string;
        timing: "immediate" | "next" | "current";
        remark?: string;
      }
    >(`${services}/adjust-quota`),
    memberCap: post<ServiceChange & { userId: string; limit: string | null; remark?: string }>(
      `${services}/member-cap`,
    ),
    payments: get<Page<Payment>, PageQuery & { organizationId?: string }>(`${payments}/list`),
    payment: get<Payment, { subscriptionId: string }>(`${payments}/detail`),
    changePayment: (
      action: "correct-receipt" | "correct-refund" | "refund",
      input: PaymentChange,
    ) => client.post(`${payments}/${action}`, input),
    prices: get<Page<Price>, PageQuery & { provider?: string; model?: string }>(
      "/platform/ai-prices/list",
    ),
    savePrice: post<PriceInput & { requestId: string }>("/platform/ai-prices/create"),
    calls: get<Page<ModelCall>, CallFilters>("/platform/ai-calls/list"),
    recalculate: post<ActionBatch, ActionResult>("/platform/ai-calls/recalculate"),
    close: post<ActionBatch, ActionResult>("/platform/ai-calls/close"),
    retention: get<{ months: number; version: number }, Record<string, never>>(
      "/platform/ai-retention/detail",
    ),
    updateRetention: post<Versioned & { months: number }>("/platform/ai-retention/update"),
    overview: get<Overview, ReportFilters>("/platform/ai-reports/overview"),
    reports: get<Page<Report>, PageQuery & ReportFilters>("/platform/ai-reports/usage/list"),
  };
}
export type AiBillingApi = ReturnType<typeof createAiBillingApi>;
