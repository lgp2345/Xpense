import { Injectable } from "@nestjs/common";
import type { ChatSpace } from "@xpense/shared";
import type { AuthContext } from "../../common/auth/auth-context.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import { AccessService } from "../iam/access.service.js";
import { ConversationUsageRepository } from "./conversation-usage.repository.js";
import type {
  MyConversationQuery,
  MyPeriodQuery,
  MyUsageQuery,
  OrgUsageQuery,
} from "./dto/usage-query.dto.js";
import { type Entitlement, EntitlementService } from "./entitlement.service.js";
import { QuotaService } from "./quota.service.js";
import { UsageQueryRepository } from "./usage-query.repository.js";

/** 共享额度仅公开整数百分比，避免先转换为浮点数导致大额 Token 计算失真。 */
function sharedPercent(used: string, limit: string) {
  const total = BigInt(limit);
  return total === 0n ? null : String((BigInt(used) * 100n + total / 2n) / total);
}

@Injectable()
export class UsageQueryService {
  constructor(
    private readonly transactions: DatabaseTransactionService,
    private readonly repo: UsageQueryRepository,
    private readonly conversationsRepo: ConversationUsageRepository,
    private readonly entitlement: EntitlementService,
    private readonly quotas: QuotaService,
    private readonly access: AccessService,
  ) {}
  private async context(tx: Tx, auth: SessionAuthContext, scope: ChatSpace) {
    const state = await this.entitlement.resolve(tx, auth, scope, new Date());
    const owner = {
      organizationId: state.organizationId,
      periodId: state.periodId,
      userId: auth.userId,
    };
    return { state, owner };
  }
  private pool(
    state: Entitlement,
    quota: { orgLimit: string; orgUsed: string; orgRemaining: string } | null,
    daily: { date: string; tokens: string }[],
  ) {
    return {
      status: state.status,
      daysRemaining: state.remainingDays,
      orgLimit: quota?.orgLimit ?? null,
      orgUsed: quota?.orgUsed ?? null,
      orgRemaining: quota?.orgRemaining ?? null,
      daily,
    };
  }
  mine(auth: SessionAuthContext, q: MyUsageQuery) {
    return this.transactions.run(async (tx) => {
      const { state, owner } = await this.context(tx, auth, q.scope);
      const periodId = q.periodId ?? owner.periodId;
      const period = periodId ? await this.repo.period(tx, owner, periodId) : null;
      const quota =
        owner.organizationId && periodId
          ? await this.quotas.get(tx, owner.organizationId, owner.userId, periodId)
          : null;
      const canReadOrg = auth.isSuperAdmin || auth.permissions.includes("ai_usage:read");
      const daily = await this.repo.personalTrend(tx, { ...owner, periodId });
      return {
        ...this.pool(state, canReadOrg ? quota : null, daily),
        sharedUsagePercent:
          !canReadOrg && quota?.effective === null
            ? sharedPercent(quota.orgUsed, quota.orgLimit)
            : null,
        userId: owner.userId,
        periodId,
        timezone: period?.timezone ?? state.timezone,
        start: period?.start ?? null,
        end: period?.end ?? null,
        resetAt: period?.resetAt.toISOString() ?? null,
        limit: quota?.effective ?? null,
        used:
          quota?.used ??
          (owner.organizationId
            ? null
            : daily.reduce((n, row) => n + BigInt(row.tokens), 0n).toString()),
        remaining: quota?.personalRemaining ?? null,
      };
    });
  }
  periods(auth: SessionAuthContext, q: MyPeriodQuery) {
    return this.transactions.run(async (tx) =>
      this.repo.periods(tx, (await this.context(tx, auth, q.scope)).owner, q),
    );
  }
  conversations(auth: SessionAuthContext, q: MyConversationQuery) {
    return this.transactions.run(async (tx) => {
      const { owner } = await this.context(tx, auth, q.scope);
      await this.repo.period(tx, owner, q.periodId);
      return this.conversationsRepo.list(tx, { ...owner, periodId: q.periodId }, q);
    });
  }
  org(auth: AuthContext, q: OrgUsageQuery) {
    this.access.assertPermission(auth, "ai_usage:read");
    return this.transactions.run(async (tx) => {
      const { state } = await this.context(
        tx,
        { ...auth, accessScope: "organization" },
        "organization",
      );
      const quota = state.periodId
        ? await this.quotas.get(tx, auth.organizationId, auth.userId, state.periodId)
        : null;
      const { trend, ...result } = await this.repo.organization(tx, auth.organizationId, q);
      return { ...result, summary: this.pool(state, quota, trend), timezone: state.timezone };
    });
  }
  details(auth: AuthContext, q: OrgUsageQuery) {
    this.access.assertPermission(auth, "ai_usage:details");
    return this.transactions.run(async (tx) => {
      const { state } = await this.context(
        tx,
        { ...auth, accessScope: "organization" },
        "organization",
      );
      return { ...(await this.repo.details(tx, auth.organizationId, q)), timezone: state.timezone };
    });
  }
}
