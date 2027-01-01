import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { ChatBatchService } from "../modules/ai-chat/chat-batch.service.js";
import { ChatTaskRepository } from "../modules/ai-chat/chat-task.repository.js";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";
import { DatabaseTransactionService } from "./database-transaction.service.js";
import { chatConversations, chatTasks, organizations } from "./schema.js";

const url = rentalTestDatabaseUrl(process.env);
it.skipIf(!url)("锁定68项，双执行器互斥，暂停使原租约失效，撤权后未执行项不提交", async () => {
  if (!url) throw Error();
  await withRentalPostgres(url, async (pg) => {
    await pg.applyMigrations();
    const userId = randomUUID(),
      organizationId = randomUUID(),
      conversationId = randomUUID();
    await pg.client`INSERT INTO users(id,username,password_hash) VALUES (${userId},'chat-batch-test','unused')`;
    await pg.db
      .insert(organizations)
      .values({ id: organizationId, name: "批量测试", createdByUserId: userId });
    await pg.db
      .insert(chatConversations)
      .values({ id: conversationId, userId, organizationId, space: "organization" });
    const auth = {
      userId,
      organizationId,
      sessionId: randomUUID(),
      accessScope: "organization" as const,
      isSuperAdmin: true,
      permissions: [],
    };
    const data = {
      ownerId: userId,
      organizationId,
      conversationId,
      action: "space.create" as const,
      status: "pending" as const,
      values: {},
      origins: {},
    };
    const items = await pg.db
      .insert(chatTasks)
      .values(Array.from({ length: 68 }, () => data))
      .returning({ id: chatTasks.id, revision: chatTasks.revision });
    const confirmQueued = vi.fn();
    const service = new ChatBatchService(
      new DatabaseTransactionService(pg.db),
      new ChatTaskRepository(pg.db),
      { confirmQueued } as never,

      { resolveSessionContext: vi.fn().mockRejectedValue(Error("撤权")) } as never,
      { admit: vi.fn() } as never,
    );
    const batch = await service.enqueue(auth, { conversationId, items });
    if (!batch) throw Error();
    await pg.db.insert(chatTasks).values(data);
    const claimed = (await Promise.all([service.claimBatch(), service.claimBatch()])).filter(
      (c) => c !== null,
    );
    expect(claimed).toHaveLength(1);
    const first = claimed[0];
    if (!first) throw Error();
    expect(first.items).toHaveLength(68);
    await service.control(auth, { id: batch.id, command: "pause" });
    expect(await service.runItem(first, 0)).toBe(false);
    await service.control(auth, { id: batch.id, command: "resume" });
    const second = await service.claimBatch();
    if (!second) throw Error();
    await service.runItem(second, 0);
    expect(confirmQueued).not.toHaveBeenCalled();
    await service.control(auth, { id: batch.id, command: "cancel" });
    expect(await service.runItem(second, 1)).toBe(false);
    expect(await service.list(auth)).toMatchObject([
      { status: "cancelled", failed: 1, cursor: 1, total: 68 },
    ]);
  });
});
