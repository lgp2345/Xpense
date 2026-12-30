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

    const entries = new PersonalEntriesService(new PersonalEntriesRepository(pg.db), transactions);
    const tasks = new ChatTaskService(repo, transactions, entries);
    const executions = new ChatExecutionRepository();
    const service = new ChatConfirmationService(repo, transactions, entries, executions, {
      admit: vi.fn(),
    } as never);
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
    const edit = await tasks.prepare(
      {
        conversationId,
        space: "personal",
        action: "entry.update",
        values: { id: a.resultId, adjustment: { mode: "delta", value: 100 } },
      },
      auth,
    );
    expect(edit.values.amountMinor).toBe(1600);
    await entries.update(auth, {
      id: a.resultId,
      kind: "expense",
      categoryKey: "food",
      amountMinor: 1800,
      occurredOn: "2026-12-13",
      note: "保留",
    });
    const confirm = (id: string) =>
      service.confirm(auth, { id, revision: 1, requestId: randomUUID(), selected: [id] });
    await confirm(edit.id);
    expect(await pg.db.select().from(personalEntries)).toMatchObject([
      { amountMinor: 1600, note: "保留" },
    ]);
    const restore = await tasks.restore(auth, edit.id);
    expect(restore.values.amountMinor).toBe(1800);
    expect(restore.id).not.toBe(edit.id);
    await confirm(restore.id);
    expect(await pg.db.select().from(personalEntries)).toMatchObject([
      { amountMinor: 1800, note: "保留" },
    ]);
    await expect(tasks.restore(auth, task.id)).rejects.toThrow();
    const create = async (values: Record<string, unknown>) =>
      tasks.prepare({ conversationId, space: "personal", action: "entry.create", values }, auth);
    const refund = await create({
      kind: "refund",
      amountMinor: 1700,
      originalEntryId: a.resultId,
      occurredOn: "2026-12-14",
    });
    const refunded = await confirm(refund.id);
    const excess = await create({
      kind: "refund",
      amountMinor: 101,
      originalEntryId: a.resultId,
      occurredOn: "2026-12-14",
    });
    await expect(confirm(excess.id)).rejects.toMatchObject({ status: 400 });
    const remove = await tasks.prepare(
      {
        conversationId,
        space: "personal",
        action: "entry.delete",
        values: { id: refunded.resultId },
      },
      auth,
    );
    await confirm(remove.id);
    await expect(tasks.restore(auth, remove.id)).rejects.toMatchObject({ status: 409 });
    const income = await create({
      kind: "income",
      categoryKey: "salary",
      amountMinor: 2000,
      occurredOn: "2026-12-14",
    });
    expect((await confirm(income.id)).resultId).toBeTruthy();
  });
});
