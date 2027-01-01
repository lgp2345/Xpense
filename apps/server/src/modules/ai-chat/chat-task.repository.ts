import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { chatAssetActions, chatBusinessActions } from "@xpense/shared";
import { and, desc, eq, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import type { AppDb, AppDbTransaction } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";
import { chatConversations as threads } from "../../db/schema/ai-chat.js";
import { chatTasks as tasks } from "../../db/schema/ai-chat-tasks.js";
import { owned } from "./ai-chat.repository.js";
import { allowedAssets } from "./asset-actions.js";
import { allowedBusiness } from "./business-actions.js";
import type { ChatOwner } from "./chat-space.js";

export type TaskRow = typeof tasks.$inferSelect;
function visible(auth: SessionAuthContext) {
  const allowed = auth.accessScope === "organization" ? allowedAssets(auth) : [];
  const business = auth.accessScope === "organization" ? allowedBusiness(auth) : [];
  const denied = [
    ...chatAssetActions.filter((k) => !allowed.includes(k)),
    ...chatBusinessActions.filter((k) => !business.includes(k)),
  ];
  const contracts = auth.isSuperAdmin || auth.permissions.includes("rental_contracts:create");
  return and(
    eq(tasks.ownerId, auth.userId),
    auth.isSuperAdmin
      ? undefined
      : sql`(${tasks.action} NOT LIKE 'cash.%' OR
    (${tasks.values} #>> '{context,target,kind}' = 'bill' AND ${auth.permissions.includes("rental_bills:read")}) OR
    (${tasks.values} #>> '{context,target,kind}' = 'settlement' AND ${auth.permissions.includes("rental_settlements:read")}))`,
    denied.length ? notInArray(tasks.action, denied) : undefined,
    or(
      isNull(tasks.organizationId),
      auth.organizationId ? eq(tasks.organizationId, auth.organizationId) : undefined,
    ),
    contracts ? undefined : sql`${tasks.action}<>'contract.create'`,
    or(
      isNull(tasks.conversationId),
      sql`EXISTS (select 1 from ${threads} where ${threads.id}=${tasks.conversationId} and ${threads.userId}=${auth.userId} and (${threads.boundOrganizationId} is null or ${threads.boundOrganizationId}=${auth.organizationId}) and (${threads.space}<>'platform' or ${auth.isSuperAdmin}))`,
    ),
  );
}
@Injectable()
export class ChatTaskRepository {
  constructor(@Inject(DB) private readonly db: AppDb) {}
  async source(tx: AppDbTransaction, owner: ChatOwner, id: string) {
    const [thread] = await tx.select().from(threads).where(owned(owner, id)).for("update");
    if (!thread) throw new NotFoundException("会话不存在");
    return thread;
  }
  /** 确认时从本人会话取得真实空间，个人会话的组织字段允许为空。 */
  async taskSpace(tx: AppDbTransaction, auth: SessionAuthContext, conversationId: string) {
    const [row] = await tx
      .select({ space: threads.space })
      .from(threads)
      .where(
        and(
          eq(threads.id, conversationId),
          eq(threads.userId, auth.userId),
          or(
            isNull(threads.organizationId),
            auth.organizationId ? eq(threads.organizationId, auth.organizationId) : undefined,
          ),
        ),
      );
    if (!row) throw new NotFoundException("会话不存在");
    return row.space;
  }
  async insert(tx: AppDbTransaction, data: typeof tasks.$inferInsert) {
    const [row] = await tx.insert(tasks).values(data).returning();
    if (!row) throw Error("任务保存失败");
    return row;
  }
  async find(auth: SessionAuthContext, id: string, tx?: AppDbTransaction) {
    const query = (tx ?? this.db)
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), visible(auth)));
    const [row] = await (tx ? query.for("update") : query);
    if (!row) throw new NotFoundException("任务不存在");
    return row;
  }
  async lockBatch(tx: AppDbTransaction, auth: SessionAuthContext, ids: string[]) {
    const rows = await tx
      .select()
      .from(tasks)
      .where(and(inArray(tasks.id, ids), visible(auth)))
      .orderBy(tasks.id)
      .for("update");
    if (rows.length !== ids.length) throw new NotFoundException("任务不存在");
    return rows;
  }
  list(auth: SessionAuthContext) {
    return this.db
      .select()
      .from(tasks)
      .where(visible(auth))
      .orderBy(desc(tasks.lastEditedAt), desc(tasks.id));
  }
  async update(
    tx: AppDbTransaction,
    row: TaskRow,
    data: Partial<
      Pick<
        TaskRow,
        | "previousValues"
        | "status"
        | "revision"
        | "values"
        | "origins"
        | "lastEditedAt"
        | "finishedAt"
      >
    >,
  ) {
    const [updated] = await tx
      .update(tasks)
      .set(data)
      .where(and(eq(tasks.id, row.id), eq(tasks.revision, row.revision)))
      .returning();
    if (!updated) throw new NotFoundException("任务不存在");
    return updated;
  }
}
