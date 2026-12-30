import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { AuditService } from "../audit/audit.service.js";
import { CommandRepository, requirePlatform, requireVersion } from "./command.repository.js";
import type { PaymentChangeDto, PaymentQuery } from "./dto/payment.dto.js";
import { PaymentRepository } from "./payment.repository.js";
import { localDateAt, localMidnight } from "./period.rules.js";
import { paymentBalance, rebuildRevenue } from "./refund.rules.js";
import { SubscriptionRepository } from "./subscription.repository.js";

@Injectable()
export class PaymentService {
  constructor(
    private readonly txs: DatabaseTransactionService,
    private readonly orders: SubscriptionRepository,
    private readonly payments: PaymentRepository,
    private readonly commands: CommandRepository,
    private readonly audit: AuditService,
  ) {}
  list(auth: SessionAuthContext, dto: PaymentQuery) {
    requirePlatform(auth);
    return this.txs.run(async (tx) => {
      const { rows, total } = await this.payments.list(tx, dto);
      const events = await this.payments.history(
        tx,
        rows.map((r) => r.order.id),
      );
      const items = rows.map(({ order, name }) => {
        const history = events.filter(
          (e) => e.subscriptionId === order.id && e.version <= order.paymentVersion,
        );
        const b = paymentBalance(history);
        return {
          organizationId: order.organizationId,
          name,
          subscriptionId: order.id,
          version: order.paymentVersion,
          start: order.localStart,
          end: order.localEnd,
          effectiveEnd: localDateAt(order.effectiveEnd, order.timezone),
          dueFen: String(order.dueFen),
          paidFen: String(b.paidFen),
          discountFen: String(order.dueFen - b.paidFen),
          refundedFen: String(b.refundedFen),
          refundableFen: String(b.refundableFen),
          paidOn: b.paidOn,
          status: b.status,
          history: history.map((e) => ({
            ...e,
            amountFen: String(e.amountFen),
            createdAt: e.createdAt.toISOString(),
          })),
        };
      });
      return { items, total, page: dto.page, pageSize: dto.pageSize };
    });
  }
  async record(auth: SessionAuthContext, dto: PaymentChangeDto) {
    requirePlatform(auth);
    const { organizationId, subscriptionId, kind, businessDate, reason } = dto;
    const actorId = auth.userId,
      action = `ai.payment.${kind}`;
    return this.txs.run(async (tx) => {
      await this.orders.lock(tx, organizationId);
      return this.commands.execute(tx, actorId, organizationId, action, dto, async () => {
        const order = await this.payments.order(tx, organizationId, subscriptionId);
        if (!order) throw new NotFoundException("订阅不存在");
        requireVersion(order.paymentVersion, dto.expectedVersion);
        const now = new Date();
        if (businessDate > localDateAt(now, "Asia/Shanghai"))
          throw new BadRequestException("业务日期不能晚于今天");
        const history = await this.payments.history(tx, [subscriptionId]);
        const originalEventId = kind === "refund" ? null : dto.originalEventId;
        if (originalEventId && !history.some((e) => e.id === originalEventId && !e.originalEventId))
          throw new BadRequestException("请引用原始凭证");
        const version = order.paymentVersion + 1;
        const event = await this.payments.append(tx, {
          organizationId,
          subscriptionId,
          actorId,
          kind,
          amountFen: BigInt(dto.amountFen),
          version,
          businessDate,
          reason,
          originalEventId,
          serviceEnd: kind === "correct-receipt" ? null : dto.serviceEnd,
        });
        const periods = await this.payments.periods(tx, subscriptionId);
        const projection = rebuildRevenue(periods, [...history, event]);
        if (projection.paidFen > order.dueFen) throw new BadRequestException("实收不能超过应收");
        const effectiveEnd = localMidnight(projection.end, order.timezone);
        if (
          effectiveEnd > order.effectiveEnd &&
          (await this.orders.overlaps(
            tx,
            organizationId,
            order.startAt,
            effectiveEnd,
            subscriptionId,
          ))
        )
          throw new ConflictException("截止日期与后续订阅冲突");
        await this.payments.allocate(tx, event, periods, projection.shares);
        await this.payments.project(tx, subscriptionId, version, effectiveEnd);
        const state = await this.orders.read(tx, organizationId, now);
        const details = {
          paymentId: event.id,
          originalEventId,
          version,
          previousVersion: order.paymentVersion,
        };
        await this.orders.event(tx, {
          actorId,
          organizationId,
          subscriptionId,
          action,
          reason,
          version: state.version + 1,
          details,
        });
        await this.audit.appendRequired(
          {
            actorUserId: actorId,
            organizationId: null,
            action,
            targetType: "ai_payment",
            targetId: event.id,
            requestId: dto.requestId,
            result: "succeeded",
            metadata: { ...details, organizationId, subscriptionId },
          },
          tx,
        );
        return {
          ...details,
          refundableFen: String(projection.refundableFen),
          refundedFen: String(projection.refundedFen),
          status: projection.status,
          effectiveEnd: projection.end,
        };
      });
    });
  }
}
