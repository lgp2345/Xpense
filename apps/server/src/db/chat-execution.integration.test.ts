import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { SessionAuthContext } from "../common/auth/session-auth-context.js";
import { ChatConfirmationService } from "../modules/ai-chat/chat-confirmation.service.js";
import { ChatExecutionRepository } from "../modules/ai-chat/chat-execution.repository.js";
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
it.skipIf(!url)("确认按任务版本幂等，撤销失败事务，拒绝跨用户和旧版本", async () => {
  if (!url) throw Error();
  await withRentalPostgres(url, async (pg) => {
    await pg.applyMigrations();
    const userId = randomUUID(),
      conversationId = randomUUID();
    await pg.client`INSERT INTO users(id,username,password_hash) VALUES (${userId},'execution-test','unused')`;
    await pg.db.insert(chatConversations).values({ userId, id: conversationId, space: "personal" });
    const auth: SessionAuthContext = {
      userId,
      sessionId: randomUUID(),
      organizationId: null,
      accessScope: "platform",
      isSuperAdmin: false,
      permissions: [],
    };
    const repo = new ChatTaskRepository(pg.db),
      transactions = new DatabaseTransactionService(pg.db);
    const tasks = new ChatTaskService(repo, transactions);
    const entries = new PersonalEntriesService(new PersonalEntriesRepository(pg.db), transactions);
    const executions = new ChatExecutionRepository();
    const service = new ChatConfirmationService(repo, transactions, entries, executions);
    const task = await tasks.prepare(
      {
        conversationId,
        space: "personal",
        action: "entry.create",
        values: {
          kind: "expense",
          categoryKey: "food",
          amountMinor: 1200,
          occurredOn: "2026-12-13",
        },
      },
      auth,
    );
    const input = { id: task.id, revision: 1, requestId: randomUUID(), selected: [task.id] };
    await expect(service.confirm({ ...auth, userId: randomUUID() }, input)).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      service.confirm(auth, { ...input, selected: [randomUUID()] }),
    ).rejects.toMatchObject({ status: 409 });
    await tasks.updateDraft(auth, { id: task.id, revision: 1, values: { amountMinor: 1500 } });
    await expect(service.confirm(auth, input)).rejects.toMatchObject({ status: 409 });
    input.revision = 2;
    vi.spyOn(executions, "record").mockRejectedValueOnce(Error("模拟审计故障"));
    await expect(service.confirm(auth, input)).rejects.toThrow();
    expect(await pg.db.select().from(personalEntries)).toHaveLength(0);
    const [a, b] = await Promise.all([
      service.confirm(auth, input),
      service.confirm(auth, { ...input, requestId: randomUUID() }),
    ]);
    expect(a).toEqual(b);
    expect(await service.confirm(auth, input)).toEqual(a);
    expect(await pg.db.select().from(personalEntries)).toMatchObject([
      { amountMinor: 1500, id: a.resultId },
    ]);
  });
});
