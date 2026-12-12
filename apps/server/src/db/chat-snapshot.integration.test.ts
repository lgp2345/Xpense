import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { AiChatRepository } from "../modules/ai-chat/ai-chat.repository.js";
import { ChatGenerationRepository } from "../modules/ai-chat/chat-generation.repository.js";
import { ChatSnapshotRepository } from "../modules/ai-chat/chat-snapshot.repository.js";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";
import { chatConversations, chatMessages } from "./schema/ai-chat.js";

const url = rentalTestDatabaseUrl(process.env);
it.skipIf(!url)("快照按会话、本人和当前权限读取，保留原序号，禁止越界", async () => {
  if (!url) throw Error("缺少测试库");
  await withRentalPostgres(url, async (pg) => {
    await pg.applyMigrations();
    const userId = randomUUID(),
      conversationId = randomUUID(),
      messageId = randomUUID();
    await pg.client`INSERT INTO users(id,username,password_hash) VALUES (${userId},'snapshot-test','unused')`;
    const owner = {
      userId,
      space: "personal" as const,
      organizationId: null,
      viewer: { isSuperAdmin: true, permissions: [] },
    };
    await pg.db
      .insert(chatConversations)
      .values({ userId, space: owner.space, id: conversationId });
    await pg.db.insert(chatMessages).values({
      conversationId,
      id: messageId,
      sequence: 1,
      role: "assistant",
      status: "completed",
      clientRequestId: randomUUID(),
      requiredPermissions: ["rental_spaces:read"],
    });
    const repo = new ChatSnapshotRepository(pg.db);
    const rows = ["甲", "乙"].map((name) => ({
      ref: { kind: "space", id: randomUUID() },
      cells: [name],
    }));
    const id = await repo.save(messageId, {
      source: "search_spaces",
      filters: { page: 1 },
      columns: ["空间"],
      rows,
      total: 2,
    });
    const history = new AiChatRepository(pg.db);
    const request = { space: owner.space, conversationId, pageSize: 10 };
    expect((await history.history(owner, request, owner.viewer)).items[0]?.blocks).toMatchObject([
      { type: "table", snapshotId: id, rows: [["甲"], ["乙"]] },
    ]);
    expect(
      (await history.history(owner, request, { isSuperAdmin: false, permissions: [] })).items[0]
        ?.blocks,
    ).toBeUndefined();
    const input = { conversationId, snapshotId: id, page: 2, pageSize: 1 };
    expect((await repo.page(owner, input)).rows).toEqual([["乙"]]);
    expect(await repo.resolveReference(owner, input, 2)).toEqual(rows[1]?.ref);
    await expect(repo.resolveReference(owner, input, 3)).rejects.toThrow();
    await expect(repo.page(owner, { ...input, conversationId: randomUUID() })).rejects.toThrow();
    await expect(repo.page({ ...owner, userId: randomUUID() }, input)).rejects.toThrow();
    await expect(
      repo.page({ ...owner, viewer: { isSuperAdmin: false, permissions: [] } }, input),
    ).rejects.toThrow();
    const generation = new ChatGenerationRepository(pg.db);
    const send = {
      space: owner.space,
      clientRequestId: randomUUID(),
      conversationId,
      text: "查看这一项",
      reference: { snapshotId: id, ordinal: 2 },
    };
    await expect(
      pg.db.transaction((tx) =>
        generation.reserve(
          tx,
          { ...owner, viewer: { permissions: [], isSuperAdmin: false } },
          send,
        ),
      ),
    ).rejects.toMatchObject({ status: 404 });
    const run = await pg.db.transaction((tx) => generation.reserve(tx, owner, send));
    expect(run).toMatchObject({
      kind: "new",
      reference: rows[1]?.ref,
      permissions: ["rental_spaces:read"],
    });
  });
});
