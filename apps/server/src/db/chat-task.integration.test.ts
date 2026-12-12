import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import type { SessionAuthContext } from "../common/auth/session-auth-context.js";
import { ChatTaskRepository } from "../modules/ai-chat/chat-task.repository.js";
import { ChatTaskService } from "../modules/ai-chat/chat-task.service.js";
import { PersonalEntriesRepository } from "../modules/personal-bookkeeping/personal-entries.repository.js";
import { PersonalEntriesService } from "../modules/personal-bookkeeping/personal-entries.service.js";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";
import { DatabaseTransactionService } from "./database-transaction.service.js";
import { chatConversations } from "./schema/ai-chat.js";
import { personalEntries } from "./schema/personal-bookkeeping.js";

const url = rentalTestDatabaseUrl(process.env);
it.skipIf(!url)("多草稿支持跨设备恢复，拒绝跨用户以及过期版本，预览不入账", async () => {
  if (!url) throw Error();
  await withRentalPostgres(url, async (pg) => {
    await pg.applyMigrations();
    const userId = randomUUID(),
      conversationId = randomUUID();
    await pg.client`INSERT INTO users(id,username,password_hash) VALUES (${userId},'task-test','unused')`;
    await pg.db.insert(chatConversations).values({ userId, id: conversationId, space: "personal" });
    const auth: SessionAuthContext = {
      userId,
      sessionId: randomUUID(),
      accessScope: "platform",
      organizationId: null,
      permissions: [],
      isSuperAdmin: false,
    };
    const service = new ChatTaskService(
      new ChatTaskRepository(pg.db),
      new DatabaseTransactionService(pg.db),
      new PersonalEntriesService(
        new PersonalEntriesRepository(pg.db),
        new DatabaseTransactionService(pg.db),
      ),
    );
    const input = {
      space: "personal" as const,
      conversationId,
      action: "entry.create" as const,
      values: { kind: "expense", amountMinor: 1800 },
    };
    const first = await service.prepare(input, auth);
    await service.prepare(input, auth);
    expect((await service.list({ ...auth, sessionId: randomUUID() })).length).toBe(2);
    expect((await service.detail(auth, first.id)).lastEditedAt).toEqual(first.lastEditedAt);
    await expect(service.detail({ ...auth, userId: randomUUID() }, first.id)).rejects.toMatchObject(
      { status: 404 },
    );
    const patch = {
      id: first.id,
      revision: 1,
      values: { occurredOn: "2026-12-12", categoryKey: "food" },
    };
    expect(await service.updateDraft(auth, patch)).toMatchObject({
      revision: 2,
      status: "pending",
    });
    await expect(service.updateDraft(auth, patch)).rejects.toMatchObject({ status: 409 });
    expect(await pg.db.select().from(personalEntries)).toHaveLength(0);
  });
});
