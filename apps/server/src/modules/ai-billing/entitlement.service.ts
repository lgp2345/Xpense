import { ForbiddenException, Injectable } from "@nestjs/common";
import type { AiServiceStatus, ChatSpace } from "@xpense/shared";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import { EntitlementRepository } from "./entitlement.repository.js";
import { type Payer, resolvePayer } from "./payer.rules.js";
import { localDateAt } from "./period.rules.js";
import { SubscriptionRepository } from "./subscription.repository.js";

export type Entitlement = Payer & {
  periodId: string | null;
  status: AiServiceStatus;
  allowed: boolean;
  reason: string | null;
  expiresOn: string | null;
  remainingDays: number | null;
  timezone: string;
  localDate: string;
  monthTokens: string | null;
};
const reasons = {
  active: null,
  paused: "AI 服务已暂停",
  expired: "AI 服务已到期",
  unopened: "尚未开通 AI 服务",
};
@Injectable()
export class EntitlementService {
  constructor(
    private readonly identities: EntitlementRepository,
    private readonly subscriptions: SubscriptionRepository,
  ) {}
  async resolve(
    tx: AppDbTransaction,
    auth: SessionAuthContext,
    space: ChatSpace,
    at: Date,
  ): Promise<Entitlement> {
    const payer = resolvePayer(auth, space);
    if (!(await this.identities.hasAccess(tx, auth.userId, payer)))
      throw new ForbiddenException("当前身份已无法访问此空间");
    if (payer.kind === "platform") {
      const timezone = "Asia/Shanghai";
      return {
        ...payer,
        periodId: null,
        status: "active",
        allowed: true,
        reason: null,
        expiresOn: null,
        remainingDays: null,
        timezone,
        localDate: localDateAt(at, timezone),
        monthTokens: null,
      };
    }
    const { periodId, status, expiresOn, remainingDays, timezone, monthTokens } =
      await this.subscriptions.read(tx, payer.organizationId, at);
    return {
      ...payer,
      periodId,
      status,
      allowed: status === "active" && periodId !== null,
      reason: reasons[status],
      expiresOn,
      remainingDays,
      timezone,
      localDate: localDateAt(at, timezone),
      monthTokens,
    };
  }
  /** 与订阅管理锁定同一组织，在拿到锁之后确定本次受理时刻。 */
  async admit(tx: AppDbTransaction, auth: SessionAuthContext, space: ChatSpace) {
    const payer = resolvePayer(auth, space);
    if (payer.organizationId) await this.subscriptions.lock(tx, payer.organizationId);
    const acceptedAt = new Date();
    const decision = await this.resolve(tx, auth, space, acceptedAt);
    if (!decision.allowed) throw new ForbiddenException(decision.reason ?? "AI 服务不可用");
    return { ...decision, acceptedAt };
  }
}
