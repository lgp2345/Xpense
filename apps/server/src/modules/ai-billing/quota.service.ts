import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { AuthContext } from "../../common/auth/auth-context.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDbTransaction as Tx } from "../../db/db.module.js";
import { AuditService } from "../audit/audit.service.js";
import { AccessService } from "../iam/access.service.js";
import { CommandRepository, requirePlatform, requireVersion } from "./command.repository.js";
import type {
  MemberCap,
  OrganizationAdjustment,
  QuotaQuery,
  QuotaUpdateDto,
  TargetQuery,
} from "./dto/quota.dto.js";
import { QuotaRepository } from "./quota.repository.js";
import { type MemberQuota, propose, quotaView } from "./quota.rules.js";
import { SubscriptionRepository } from "./subscription.repository.js";

@Injectable()
export class QuotaService {
  constructor(
    private readonly transactions: DatabaseTransactionService,
    private readonly subscriptions: SubscriptionRepository,
    private readonly quotas: QuotaRepository,
    private readonly commands: CommandRepository,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  get(tx: Tx, organizationId: string, userId: string, periodId: string): Promise<MemberQuota> {
    return this.quotas.self(tx, organizationId, userId, periodId);
  }
  async list(auth: AuthContext, query: QuotaQuery) {
    this.access.assertPermission(auth, "ai_quotas:read");
    return this.transactions.run(async (tx) => {
      const { organizationId } = auth;
      const { periodId } = await this.subscriptions.read(tx, organizationId, new Date());
      if (!periodId) return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
      const page = await this.quotas.members(tx, organizationId, query);
      return {
        ...page,
        items: await this.quotas.snapshots(tx, organizationId, periodId, page.items),
      };
    });
  }
  async targets(auth: AuthContext, query: TargetQuery) {
    this.access.assertPermission(auth, `ai_quotas:${query.action}`);
    return this.transactions.run(async (tx) => {
      const { organizationId } = auth;
      const { periodId } = await this.subscriptions.read(tx, organizationId, new Date());
      const page = await this.quotas.members(tx, organizationId, query);
      const rows = periodId
        ? await this.quotas.snapshots(tx, organizationId, periodId, page.items)
        : [];
      return {
        ...page,
        items: page.items.map((member, i) => ({
          ...member,
          periodId,
          version: rows[i]?.version ?? 0,
        })),
      };
    });
  }
  async update(auth: AuthContext, dto: QuotaUpdateDto) {
    const { organizationId, userId: actorId } = auth;
    this.access.assertPermission(auth, "ai_quotas:update");
    return this.transactions.run(async (tx) => {
      await this.subscriptions.lock(tx, organizationId);
      this.access.assertPermission(
        await this.access.resolveSessionContext(auth, tx),
        "ai_quotas:update",
      );
      return this.commands.execute(
        tx,
        actorId,
        organizationId,
        "ai.quota.update",
        dto,
        async () => {
          const { periodId } = await this.subscriptions.read(tx, organizationId, new Date());
          if (!periodId || dto.periodId !== periodId) throw new ConflictException("账期已变更");
          const before = await this.member(tx, organizationId, dto.userId, periodId);
          requireVersion(before.version, dto.expectedVersion);
          const result = propose(before, dto);
          if (result.reason) throw new BadRequestException(result.reason);
          await this.quotas.save(tx, { ...dto, organizationId, actorId }, [result]);
          await this.audit.appendRequired(
            {
              actorUserId: actorId,
              organizationId,
              action: "ai.quota.update",
              targetType: "user",
              targetId: dto.userId,
              requestId: dto.requestId,
              result: "succeeded",
            },
            tx,
          );
          return { ...result.after, original: before[dto.duration], target: dto.limit };
        },
      );
    });
  }
  private async member(tx: Tx, organizationId: string, userId: string, periodId: string) {
    const members = await this.quotas.selected(tx, organizationId, [userId], true);
    if (!members.length) throw new NotFoundException("未找到成员");
    const [before] = await this.quotas.snapshots(tx, organizationId, periodId, members, true);
    if (!before) throw new NotFoundException("未找到成员");
    return before;
  }
  async platformChange(auth: SessionAuthContext, dto: MemberCap | OrganizationAdjustment) {
    requirePlatform(auth);
    const { organizationId } = dto,
      actorId = auth.userId;
    const action = "userId" in dto ? "member-cap" : "adjust-quota";
    return this.transactions.run(async (tx) => {
      await this.subscriptions.lock(tx, organizationId);
      return this.commands.execute(tx, actorId, organizationId, action, dto, async () => {
        const now = new Date();
        const state = await this.subscriptions.read(tx, organizationId, now);
        requireVersion(state.version, dto.expectedVersion);
        const { periodId, subscriptionId } = state;
        if (!periodId || !subscriptionId) throw new ConflictException("当前没有可调整的账期");
        let details: Record<string, unknown>;
        if ("userId" in dto) {
          const before = await this.member(tx, organizationId, dto.userId, periodId);
          const after = quotaView({
            ...before,
            platformCap: dto.limit,
            version: before.version + 1,
          });
          await this.quotas.save(
            tx,
            { actorId, organizationId, duration: "cap", remark: dto.remark },
            [{ before, after }],
          );
          details = {
            periodId,
            userId: dto.userId,
            original: before.platformCap,
            target: dto.limit,
            effective: after.effective,
          };
        } else {
          const affected = await this.quotas.adjust(tx, periodId, dto);
          if (!affected.length) throw new ConflictException("当前订阅没有下一账期");
          details = { periodId, timing: dto.timing, affected, target: dto.monthTokens };
        }
        await this.subscriptions.event(tx, {
          action,
          organizationId,
          subscriptionId,
          actorId,
          version: state.version + 1,
          reason: dto.remark,
          details,
        });
        await this.audit.appendRequired(
          {
            actorUserId: actorId,
            organizationId: null,
            action: `ai.subscription.${action}`,
            targetType: "ai_subscription",
            targetId: subscriptionId,
            requestId: dto.requestId,
            result: "succeeded",
          },
          tx,
        );
        return { ...(await this.subscriptions.read(tx, organizationId, now)), details };
      });
    });
  }
}
