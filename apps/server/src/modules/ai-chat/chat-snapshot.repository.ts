import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import type { AppDb, AppDbExecutor } from "../../db/db.module.js";
import { DB } from "../../db/db.tokens.js";
import {
  chatMessages as messages,
  chatSnapshots as snapshots,
  chatConversations as threads,
} from "../../db/schema/ai-chat.js";
import { owned } from "./ai-chat.repository.js";
import { captureRows, referenceAt, type SnapshotRow } from "./chat-references.js";
import { canReadReply } from "./chat-reply-access.js";
import type { ChatOwner } from "./chat-space.js";

type Lookup = { conversationId: string; snapshotId: string };
export type SnapshotInput = {
  source: string;
  filters: Record<string, unknown>;
  columns: string[];
  rows: SnapshotRow[];
  total: number;
  totals?: Record<string, string>;
};

@Injectable()
export class ChatSnapshotRepository {
  constructor(@Inject(DB) private readonly db: AppDb) {}
  async save(messageId: string, input: SnapshotInput) {
    const captured = captureRows(input.rows, input.total);
    const [row] = await this.db
      .insert(snapshots)
      .values({ ...input, ...captured, totals: input.totals ?? captured.totals, messageId })
      .returning({ id: snapshots.id });
    if (!row) throw new Error("保存查询快照失败");
    return row.id;
  }
  async page(owner: ChatOwner, input: Lookup & { page: number; pageSize: number }) {
    const { snapshot: data } = await readSnapshot(this.db, owner, input);
    const start = (input.page - 1) * input.pageSize;
    return {
      snapshotId: data.id,
      queriedAt: data.queriedAt.toISOString(),
      total: data.total,
      totals: data.totals,
      truncated: data.truncated,
      columns: data.columns,
      rows: data.rows.slice(start, start + input.pageSize).map((row) => row.cells),
      savedCount: data.rows.length,
      page: input.page,
      pageSize: input.pageSize,
    };
  }
  async resolveReference(owner: ChatOwner, input: Lookup, ordinal: number) {
    return referenceAt((await readSnapshot(this.db, owner, input)).snapshot.rows, ordinal);
  }
}
export async function readSnapshot(db: AppDbExecutor, owner: ChatOwner, input: Lookup) {
  const [result] = await db
    .select({ snapshot: snapshots, permissions: messages.requiredPermissions })
    .from(snapshots)
    .innerJoin(messages, eq(messages.id, snapshots.messageId))
    .innerJoin(threads, eq(threads.id, messages.conversationId))
    .where(
      and(
        eq(snapshots.id, input.snapshotId),
        owned(owner, input.conversationId),
        eq(messages.containsContact, false),
        sql`${messages.terminationReason} IS DISTINCT FROM 'disconnect'`,
      ),
    );
  if (!result || !owner.viewer || !canReadReply(owner.viewer, result.permissions))
    throw new NotFoundException("历史查询不存在");
  return result;
}
