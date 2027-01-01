import { randomUUID } from "node:crypto";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { AuthContext } from "../../common/auth/auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { AuditService } from "../audit/audit.service.js";
import { AccessService } from "../iam/access.service.js";
import { CommandRepository } from "./command.repository.js";
import {
  type ApplyQuotaBatchDto,
  type BatchSelectionDto,
  batchSelectionSchema,
} from "./dto/quota.dto.js";
import { QuotaRepository } from "./quota.repository.js";
import { type MemberChange, type MemberQuota, propose } from "./quota.rules.js";
import { SubscriptionRepository } from "./subscription.repository.js";

export function reviewQuota(member: MemberQuota, change: MemberChange) {
  const { after, reason } = propose(member, change);
  return {
    userId: member.userId,
    username: member.username,
    version: member.version,
    original: member[change.duration],
    target: change.limit,
    effective: reason ? member.effective : after.effective,
    reason,
  };
}
type Decision = ReturnType<typeof reviewQuota>;
export type BatchPreview = {
  previewId: string;
  periodId: string;
  items: Decision[];
  allowed: number;
  skipped: number;
};
export type BatchOutcome = { batchId: string; items: Decision[]; updated: number; skipped: number };

@Injectable()
export class QuotaBatchService {
  constructor(
    private readonly transactions: DatabaseTransactionService,
    private readonly subscriptions: SubscriptionRepository,
    private readonly quotas: QuotaRepository,
    private readonly commands: CommandRepository,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async preview(auth: AuthContext, dto: BatchSelectionDto): Promise<BatchPreview> {
    this.access.assertPermission(auth, "ai_quotas:batch_update");
    const { organizationId, userId: actorId } = auth;
    return this.transactions.run(async (tx) => {
      const { periodId } = await this.subscriptions.read(tx, organizationId, new Date());
      if (!periodId) throw new ConflictException("没有当前账期");
      const userIds = [...new Set(dto.userIds)].sort();
      const members = await this.quotas.selected(tx, organizationId, userIds, false);
      if (members.length !== userIds.length) throw new NotFoundException("未找到所选成员");
      const current = await this.quotas.snapshots(tx, organizationId, periodId, members);
      const items = current.map((member) => reviewQuota(member, dto));
      const allowed = items.filter((item) => !item.reason).length;
      const preview = {
        previewId: randomUUID(),
        periodId,
        items,
        allowed,
        skipped: items.length - allowed,
      };
      await this.quotas.savePreview(tx, {
        id: preview.previewId,
        organizationId,
        periodId,
        actorId,
        selection: { ...dto, userIds },
        preview,
      });
      return preview;
    });
  }

  async apply(auth: AuthContext, dto: ApplyQuotaBatchDto): Promise<BatchOutcome> {
    this.access.assertPermission(auth, "ai_quotas:batch_update");
    const { organizationId, userId: actorId } = auth;
    return this.transactions.run(async (tx) => {
      await this.subscriptions.lock(tx, organizationId);
      this.access.assertPermission(
        await this.access.resolveSessionContext(auth, tx),
        "ai_quotas:batch_update",
      );
      return this.commands.execute(tx, actorId, organizationId, "ai.quota.batch", dto, async () => {
        const row = await this.quotas.lockPreview(tx, dto.previewId, organizationId, actorId);
        if (!row) throw new NotFoundException("未找到批次");
        const { periodId } = await this.subscriptions.read(tx, organizationId, new Date());
        if (row.confirmedAt || row.periodId !== periodId)
          throw new ConflictException("批次已确认或账期已变更，请重新预览");
        const selection = batchSelectionSchema.parse(row.selection);
        const members = await this.quotas.selected(tx, organizationId, selection.userIds, true);
        const current = await this.quotas.snapshots(tx, organizationId, periodId, members, true);
        const byId = new Map(current.map((member) => [member.userId, member]));
        const preview = row.preview as BatchPreview;
        const updates: ReturnType<typeof propose>[] = [];
        const items = preview.items.map((item) => {
          const member = byId.get(item.userId);
          if (!member) return { ...item, reason: "成员已不可用" };
          if (member.version !== item.version)
            return { ...item, effective: member.effective, reason: "设置已变更，请重新预览" };
          const result = reviewQuota(member, selection);
          if (!result.reason) updates.push(propose(member, selection));
          return result;
        });
        await this.quotas.save(
          tx,
          { ...selection, actorId, organizationId, batchId: row.id },
          updates,
        );
        const outcome = {
          batchId: row.id,
          items,
          updated: updates.length,
          skipped: items.length - updates.length,
        };
        await this.quotas.finish(tx, row.id, outcome);
        await this.audit.appendRequired(
          {
            actorUserId: actorId,
            organizationId,
            action: "ai.quota.batch",
            targetType: "ai_quota_batch",
            targetId: row.id,
            requestId: dto.requestId,
            result: "succeeded",
            metadata: { updated: outcome.updated, skipped: outcome.skipped },
          },
          tx,
        );
        return outcome;
      });
    });
  }
}
