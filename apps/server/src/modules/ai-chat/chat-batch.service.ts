import { randomUUID } from "node:crypto";
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import type { AppDbTransaction } from "../../db/db.module.js";
import { chatBatches as batches, chatTasks as tasks } from "../../db/schema/ai-chat-tasks.js";
import { EntitlementService } from "../ai-billing/entitlement.service.js";
import { AccessService } from "../iam/access.service.js";
import { batchPolicy } from "./chat-batch-policy.js";
import { ChatConfirmationService } from "./chat-confirmation.service.js";
import { ChatTaskRepository } from "./chat-task.repository.js";
import { scopedOwner } from "./chat-tool-scope.js";

export const batchSchema = z
  .strictObject({
    conversationId: z.uuid(),
    items: z
      .array(z.strictObject({ id: z.uuid(), revision: z.int().positive() }))
      .min(1)
      .max(1000),
  })
  .refine((v) => new Set(v.items.map((i) => i.id)).size === v.items.length);
export const controlSchema = z.strictObject({
  id: z.uuid(),
  command: z.enum(["pause", "resume", "cancel"]),
});
type Batch = typeof batches.$inferSelect;
function owned(auth: SessionAuthContext) {
  if (auth.accessScope !== "organization") throw new ForbiddenException("请选择组织");
  return and(eq(batches.ownerId, auth.userId), eq(batches.organizationId, auth.organizationId));
}
@Injectable()
export class ChatBatchService {
  constructor(
    private readonly transactions: DatabaseTransactionService,
    private readonly repo: ChatTaskRepository,
    private readonly confirmation: ChatConfirmationService,
    private readonly access: AccessService,
    private readonly entitlement: EntitlementService,
  ) {}
  enqueue(auth: SessionAuthContext, input: z.output<typeof batchSchema>) {
    if (auth.accessScope !== "organization") throw new ForbiddenException("请选择组织");
    return this.transactions.run(async (tx) => {
      await this.repo.source(tx, scopedOwner(auth, "organization"), input.conversationId);
      const revisions = new Map(input.items.map((item) => [item.id, item.revision]));
      const rows = await this.repo.lockBatch(tx, auth, [...revisions.keys()]);
      if (
        rows.some(
          (row) =>
            row.status !== "pending" ||
            row.revision !== revisions.get(row.id) ||
            row.conversationId !== input.conversationId ||
            row.organizationId !== auth.organizationId,
        )
      )
        throw new ConflictException("预览已变更");
      await this.entitlement.admit(tx, auth, "organization");
      const action = rows[0]?.action;
      if (!action || rows.some((row) => row.action !== action))
        throw new ConflictException("每批请选择同一种操作");
      const notesOnly = rows.every(
        (row) =>
          Object.hasOwn(row.values, "note") &&
          Object.keys(row.values).every((k) => ["id", "note", "context"].includes(k)),
      );
      const batchSize = batchPolicy(action, input.items.length, notesOnly);
      const [active] = await tx
        .select({ id: batches.id })
        .from(batches)
        .where(
          and(
            owned(auth),
            eq(batches.conversationId, input.conversationId),
            eq(batches.action, action),
            inArray(batches.status, ["queued", "paused"]),
          ),
        )
        .limit(1);
      if (active) throw new ConflictException("已有同类批次未结束");
      await tx
        .update(tasks)
        .set({ status: "queued" })
        .where(
          inArray(
            tasks.id,
            input.items.map((i) => i.id),
          ),
        );
      const [batch] = await tx
        .insert(batches)
        .values({
          ownerId: auth.userId,
          sessionId: auth.sessionId,
          organizationId: auth.organizationId,
          conversationId: input.conversationId,
          items: input.items,
          action,
          status: "queued",
          batchSize,
        })
        .returning({ id: batches.id });
      return batch;
    });
  }
  list(auth: SessionAuthContext) {
    if (auth.accessScope !== "organization") return Promise.resolve([]);
    return this.transactions.run(async (tx) =>
      tx
        .select({
          id: batches.id,
          conversationId: batches.conversationId,
          action: batches.action,
          cursor: batches.cursor,
          failed: batches.failed,
          total: sql<number>`jsonb_array_length(${batches.items})`,
          status: batches.status,
        })
        .from(batches)
        .where(owned(auth)),
    );
  }
  control(auth: SessionAuthContext, { id, command }: z.output<typeof controlSchema>) {
    return this.transactions.run(async (tx) => {
      const [batch] = await tx
        .select()
        .from(batches)
        .where(and(owned(auth), eq(batches.id, id)))
        .for("update");
      if (!batch) throw new NotFoundException("批次不存在");
      if (
        !["queued", "paused"].includes(batch.status) ||
        (command === "resume" && batch.status !== "paused")
      )
        throw new ConflictException("状态已变化");
      if (command === "cancel")
        await tx
          .update(tasks)
          .set({ status: "cancelled", finishedAt: new Date() })
          .where(
            and(
              eq(tasks.status, "queued"),
              inArray(
                tasks.id,
                batch.items.slice(batch.cursor).map((i) => i.id),
              ),
            ),
          );
      const status =
        command === "cancel" ? "cancelled" : command === "resume" ? "queued" : "paused";
      await tx
        .update(batches)
        .set({
          status,
          leaseId: null,
          leaseUntil: null,
          sessionId: auth.sessionId,
          finishedAt: command === "cancel" ? new Date() : null,
        })
        .where(eq(batches.id, id));
      return { status };
    });
  }
  claimBatch() {
    return this.transactions.run(async (tx) => {
      const [row] = await tx
        .select()
        .from(batches)
        .where(
          and(
            eq(batches.status, "queued"),
            or(isNull(batches.leaseUntil), lt(batches.leaseUntil, sql`now()`)),
          ),
        )
        .orderBy(batches.createdAt)
        .limit(1)
        .for("update", { skipLocked: true });
      if (!row) return null;
      const leaseId = randomUUID();
      await tx
        .update(batches)
        .set({ leaseId, leaseUntil: sql`now()+interval '60 seconds'` })
        .where(eq(batches.id, row.id));
      return { ...row, leaseId };
    });
  }
  private async advance(tx: AppDbTransaction, batch: Batch, failed: boolean, release: boolean) {
    const cursor = batch.cursor + 1;
    const done = cursor === batch.items.length;
    await tx
      .update(batches)
      .set({
        cursor,
        failed: batch.failed + Number(failed),
        status: done ? "completed" : "queued",
        finishedAt: done ? new Date() : null,
        leaseId: done || release ? null : batch.leaseId,
        leaseUntil: done || release ? null : sql`now()+interval '60 seconds'`,
      })
      .where(eq(batches.id, batch.id));
  }
  async runItem(claim: Batch & { leaseId: string }, cursor: number) {
    const current = and(
      eq(batches.id, claim.id),
      eq(batches.status, "queued"),
      eq(batches.leaseId, claim.leaseId),
      eq(batches.cursor, cursor),
      gt(batches.leaseUntil, sql`now()`),
    );
    const release = cursor + 1 === claim.cursor + claim.batchSize;
    try {
      return await this.transactions.run(async (tx) => {
        const [batch] = await tx.select().from(batches).where(current).for("update");
        const item = batch?.items[cursor];
        if (!batch || !item) return false;
        const auth = await this.access.resolveSessionContext(
          {
            userId: batch.ownerId,
            organizationId: batch.organizationId,
            sessionId: batch.sessionId,
          },
          tx,
        );
        if (auth.userId !== batch.ownerId || auth.organizationId !== batch.organizationId)
          throw new ForbiddenException();
        await this.confirmation.confirmQueued(tx, auth, {
          ...item,
          action: batch.action,
          organizationId: batch.organizationId,
          conversationId: batch.conversationId,
        });
        await this.advance(tx, batch, false, release);
        return true;
      });
    } catch {
      // 游标与业务凭证同事务提交。只在重新锁定同一游标后标记失败，不自动重放。
      return this.transactions.run(async (tx) => {
        const [batch] = await tx.select().from(batches).where(current).for("update");
        const item = batch?.items[cursor];
        if (!batch || !item) return false;
        await tx
          .update(tasks)
          .set({
            status: batch.conversationId ? "pending" : "cancelled",
            finishedAt: batch.conversationId ? null : new Date(),
            revision: item.revision + 1,
          })
          .where(
            and(
              eq(tasks.id, item.id),
              eq(tasks.organizationId, batch.organizationId),
              eq(tasks.ownerId, batch.ownerId),
              eq(tasks.revision, item.revision),
              eq(tasks.status, "queued"),
            ),
          );
        await this.advance(tx, batch, true, release);
        return true;
      });
    }
  }
}
