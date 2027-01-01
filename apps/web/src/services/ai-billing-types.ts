import type { AiCostStatus, AiServiceStatus, ChatSpace } from "@xpense/shared";

export type PageQuery = { page: number; pageSize: number };
export type Page<T> = PageQuery & { items: T[]; total: number };
export type Period = { periodId: string; start: string; end: string };
export type Pool = {
  status: AiServiceStatus;
  daysRemaining: number | null;
  orgLimit: string | null;
  orgUsed: string | null;
  orgRemaining: string | null;
  daily: { date: string; tokens: string }[];
};
export type MyUsage = Pool & {
  sharedUsagePercent: string | null;
  timezone: string;
  periodId: string | null;
  start: string | null;
  end: string | null;
  resetAt: string | null;
  limit: string | null;
  used: string | null;
  remaining: string | null;
};
export type ConversationUsage = {
  title: string | null;
  deletedCount: number;
  messages: number;
  tokens: string;
  lastUsedAt: string;
};
export type UsageFilters = PageQuery & {
  keyword?: string;
  from?: string;
  to?: string;
  memberId?: string;
  scope?: Exclude<ChatSpace, "platform">;
};
export type UsageRow = { memberId: string; name: string; messages: number; tokens: string | null };
export type UsageDetail = UsageRow & { scope: ChatSpace; model: string; calledAt: string };
export type Target = { userId: string; username: string; version: number; periodId: string | null };
export type Quota = Target & {
  platformCap: string | null;
  longTerm: string | null;
  temporary: string | null;
  effective: string | null;
  used: string;
  personalRemaining: string | null;
  orgRemaining: string | null;
};
export type Versioned = { expectedVersion: number; requestId: string };
export type QuotaChange = {
  limit: string | null;
  duration: "longTerm" | "temporary";
  keepTemporary?: boolean;
  remark?: string;
};
export type QuotaResult = {
  userId: string;
  username: string;
  version: number;
  original: string | null;
  target: string | null;
  effective: string | null;
  reason: string | null;
};
export type Preview = {
  previewId: string;
  periodId: string;
  allowed: number;
  skipped: number;
  items: QuotaResult[];
};
export type BatchResult = {
  batchId: string;
  updated: number;
  skipped: number;
  items: QuotaResult[];
};

export type Organization = { organizationId: string; organizationName: string };
export type Subscription = Organization & {
  timezone: string;
  version: number;
  status: AiServiceStatus;
  periodId: string | null;
  subscriptionId: string | null;
  localStart: string | null;
  localEnd: string | null;
  expiresOn: string | null;
  remainingDays: number | null;
  rentFen: string | null;
  monthTokens: string | null;
  nextStart: string;
  anchorDay: number | null;
};
export type CapMember = Pick<Quota, "userId" | "username" | "platformCap">;
export type ServiceChange = Versioned & { organizationId: string; reason?: string };
export type Purchase = ServiceChange & {
  mode: "open" | "renew";
  startLocalDate: string;
  months: number;
  rentFen: string;
  monthTokens: string;
  paidFen: string;
  paidOn: string;
  remark?: string;
};
export type PaymentEvent = {
  id: string;
  kind: "receipt" | "correct-receipt" | "refund" | "correct-refund";
  originalEventId: string | null;
  amountFen: string;
  businessDate: string;
  serviceEnd: string | null;
  reason: string;
  actorId: string;
  createdAt: string;
};
export type Payment = {
  organizationId: string;
  name: string;
  start: string;
  end: string;
  subscriptionId: string;
  version: number;
  dueFen: string;
  paidFen: string;
  discountFen: string;
  paidOn: string;
  refundedFen: string;
  refundableFen: string;
  status: string;
  effectiveEnd: string;
  history: PaymentEvent[];
};
export type PaymentChange = Versioned & {
  organizationId: string;
  subscriptionId: string;
  amountFen: string;
  businessDate: string;
  reason: string;
  serviceEnd?: string;
  originalEventId?: string;
};

export type Rates = { rateHit: string; rateMiss: string; rateOutput: string };
export type PriceWindow = Rates & { weekday: number; start: string; end: string };
export type PriceInput = Rates & {
  provider: string;
  model: string;
  timeZone: string;
  effectiveAt: string;
  windows: PriceWindow[];
};
export type Price = PriceInput & { id: string; status: "current" | "future" | "historical" };
export type ReportFilters = {
  keyword?: string;
  scope?: "all" | "platform" | "organization";
  organizationId?: string;
  from?: string;
  to?: string;
};
export type CallFilters = PageQuery &
  ReportFilters & { model?: string; provider?: string; status?: AiCostStatus; reason?: string };
export type ModelCall = {
  id: string;
  version: number;
  organizationId: string | null;
  organizationName: string | null;
  calledAt: string;
  provider: string;
  model: string;
  priceVersionId: string | null;
  tokens: string | null;
  cost: string | null;
  status: AiCostStatus;
  reason: string | null;
};
export type ActionBatch = {
  requestId: string;
  items: {
    id: string;
    version: number;
    inputTokens?: string;
    outputTokens?: string;
    cacheHitTokens?: string;
  }[];
  reason?: string;
};
export type ActionResult = { items: { id: string; updated: boolean; reason?: string }[] };
export type Report = {
  calls: number;
  organizationId: string | null;
  organizationName: string | null;
  receipts: string;
  refunds: string;
  revenue: string;
  calculatedCost: string | null;
  estimatedCost: string | null;
  pendingCount: number;
  unavailableCount: number;
  margin: string;
  marginRate: string | null;
  tokens: string | null;
};
export type Overview = Report & { platformTokens: string | null; platformCost: string | null };
