import { BadRequestException, ConflictException, Injectable } from "@nestjs/common";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { AuditService } from "../audit/audit.service.js";
import { allocateReceipt } from "./allocation.rules.js";
import { CommandRepository, requirePlatform, requireVersion } from "./command.repository.js";
import type {
  PurchaseDto,
  StatusDto,
  SubscriptionDetail,
  SubscriptionQuery,
} from "./dto/subscription.dto.js";
import { PaymentRepository } from "./payment.repository.js";
import { buildPeriods, localDateAt } from "./period.rules.js";
import { QuotaRepository } from "./quota.repository.js";
import { SubscriptionRepository, type SubscriptionView } from "./subscription.repository.js";

export function purchaseAmounts(dto: PurchaseDto) {
  const dueFen = BigInt(dto.rentFen) * BigInt(dto.months);
  const paidFen = BigInt(dto.paidFen);
  if (dueFen > 9223372036854775807n || paidFen > dueFen)
    throw new BadRequestException("请核对月租和实收金额");
  return { dueFen, paidFen, discountFen: dueFen - paidFen };
}
export type PurchaseView = SubscriptionView & {
  orderId: string;
  start: string;
  end: string;
  dueFen: string;
  paidFen: string;
  discountFen: string;
};
@Injectable()
export class SubscriptionService {
  constructor(
    private readonly transactions: DatabaseTransactionService,
    private readonly subscriptions: SubscriptionRepository,
    private readonly commands: CommandRepository,
    private readonly payments: PaymentRepository,
    private readonly audit: AuditService,
    private readonly quotas: QuotaRepository,
  ) {}

  list(auth: SessionAuthContext, query: SubscriptionQuery) {
    requirePlatform(auth);
    return this.transactions.run((tx) => this.subscriptions.list(tx, query, new Date()));
  }
  detail(auth: SessionAuthContext, query: SubscriptionDetail) {
    requirePlatform(auth);
    return this.transactions.run(async (tx) => {
      const state = await this.subscriptions.read(tx, query.organizationId, new Date());
      const members = await this.quotas.caps(tx, query.organizationId, {
        page: query.memberPage ?? 1,
        pageSize: query.memberPageSize,
        keyword: query.keyword,
      });
      return { ...state, members };
    });
  }
  async purchase(auth: SessionAuthContext, dto: PurchaseDto): Promise<PurchaseView> {
    requirePlatform(auth);
    const { organizationId, mode, months, startLocalDate } = dto;
    const actorId = auth.userId;
    return this.transactions.run(async (tx) => {
      await this.subscriptions.lock(tx, organizationId);
      return this.commands.execute(
        tx,
        actorId,
        organizationId,
        `ai.subscription.${mode}`,
        dto,
        async () => {
          const now = new Date();
          const state = await this.subscriptions.read(tx, organizationId, now);
          requireVersion(state.version, dto.expectedVersion);
          if ((mode === "open") !== (state.status === "unopened"))
            throw new ConflictException("开通状态已变更");
          if (mode === "renew" && startLocalDate !== state.nextStart)
            throw new ConflictException("续费起始日已变更");
          if (
            (mode === "open" && startLocalDate > state.nextStart) ||
            dto.paidOn > localDateAt(now, "Asia/Shanghai")
          )
            throw new BadRequestException("请核对开通日和收款日");
          const { dueFen, paidFen, discountFen } = purchaseAmounts(dto);
          const anchorDay = state.anchorDay ?? Temporal.PlainDate.from(startLocalDate).day;
          const timezone = state.timezone;
          const periods = buildPeriods({ startLocalDate, anchorDay, months, timezone });
          const first = periods[0],
            last = periods.at(-1);
          if (!first || !last) throw new BadRequestException("购买月数无效");
          if (await this.subscriptions.overlaps(tx, organizationId, first.startAt, last.endAt))
            throw new ConflictException("服务区间重叠");
          const previous = await this.subscriptions.latest(tx, organizationId);
          const { order, rows } = await this.subscriptions.create(
            tx,
            {
              organizationId,
              actorId,
              months,
              timezone,
              anchorDay,
              previousId: previous?.id ?? null,
              localStart: first.localStart,
              localEnd: last.localEnd,
              startAt: first.startAt,
              endAt: last.endAt,
              effectiveEnd: last.endAt,
              monthTokens: BigInt(dto.monthTokens),
              rentFen: BigInt(dto.rentFen),
              dueFen,
            },
            periods,
          );
          const event = await this.payments.append(tx, {
            actorId,
            organizationId,
            subscriptionId: order.id,
            amountFen: paidFen,
            kind: "receipt",
            version: 1,
            businessDate: dto.paidOn,
            reason: dto.remark ?? "",
          });
          await this.payments.allocate(tx, event, rows, allocateReceipt(paidFen, periods));
          await this.subscriptions.event(tx, {
            actorId,
            organizationId,
            subscriptionId: order.id,
            version: state.version + 1,
            action: state.status === "expired" ? "restart" : mode,
            details: { paymentId: event.id },
          });
          await this.audit.appendRequired(
            {
              actorUserId: actorId,
              organizationId: null,
              action: `ai.subscription.${mode}`,
              targetType: "ai_subscription",
              targetId: order.id,
              result: "succeeded",
              requestId: dto.requestId,
              metadata: { organizationId, paymentId: event.id },
            },
            tx,
          );
          return {
            ...(await this.subscriptions.read(tx, organizationId, now)),
            orderId: order.id,
            start: order.localStart,
            end: order.localEnd,
            dueFen: String(dueFen),
            paidFen: String(paidFen),
            discountFen: String(discountFen),
          };
        },
      );
    });
  }
  async changeStatus(auth: SessionAuthContext, dto: StatusDto, action: "pause" | "resume") {
    requirePlatform(auth);
    const { organizationId, expectedVersion, reason } = dto;
    const actorId = auth.userId;
    if (action === "pause" && !reason?.trim()) throw new BadRequestException("请填写暂停原因");
    return this.transactions.run(async (tx) => {
      await this.subscriptions.lock(tx, organizationId);
      return this.commands.execute(
        tx,
        actorId,
        organizationId,
        `ai.subscription.${action}`,
        dto,
        async () => {
          const now = new Date();
          const current = await this.subscriptions.read(tx, organizationId, now);
          requireVersion(current.version, expectedVersion);
          if (
            !current.subscriptionId ||
            current.status !== (action === "pause" ? "active" : "paused")
          )
            throw new ConflictException("服务状态已变更");
          await this.subscriptions.event(tx, {
            organizationId,
            actorId,
            action,
            reason,
            version: current.version + 1,
            subscriptionId: current.subscriptionId,
          });
          await this.audit.appendRequired(
            {
              actorUserId: actorId,
              organizationId: null,
              action: `ai.subscription.${action}`,
              targetType: "ai_subscription",
              targetId: current.subscriptionId,
              requestId: dto.requestId,
              result: "succeeded",
            },
            tx,
          );
          return this.subscriptions.read(tx, organizationId, now);
        },
      );
    });
  }
}
