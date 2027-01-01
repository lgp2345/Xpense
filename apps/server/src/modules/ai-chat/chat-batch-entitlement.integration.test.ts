import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { chatConversations, chatExecutions, chatTasks } from "../../db/schema.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { EntitlementRepository } from "../ai-billing/entitlement.repository.js";
import { EntitlementService } from "../ai-billing/entitlement.service.js";
import {
  billingServices,
  billingTestUrl,
  open,
  platform,
  setupBilling,
} from "../ai-billing/subscription.test-fixture.js";
import { ChatBatchService } from "./chat-batch.service.js";
import { ChatConfirmationService } from "./chat-confirmation.service.js";
import { ChatExecutionRepository } from "./chat-execution.repository.js";
import { ChatTaskRepository } from "./chat-task.repository.js";

afterEach(() => vi.useRealTimers());
it.skipIf(!billingTestUrl)(
  "暂停后禁止新确认和入队，已入队项仍按锁定版本执行，重复执行不会重记",
  async () => {
    if (!billingTestUrl) throw Error("缺少隔离库");
    await withRentalPostgres(billingTestUrl, async (pg) => {
      await pg.applyMigrations();
      await setupBilling(pg.db);
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2027-03-15T05:00:00Z"));
      const { orders, txs, subscriptions } = billingServices(pg.db);
      await subscriptions.purchase(platform, open);
      const auth = {
        ...platform,
        accessScope: "organization" as const,
        organizationId: open.organizationId,
      };
      const { organizationId, userId } = auth;
      const entitlement = new EntitlementService(new EntitlementRepository(), orders);
      const repo = new ChatTaskRepository(pg.db);
      const business = { execute: vi.fn().mockResolvedValue(randomUUID()) };
      const confirmation = new ChatConfirmationService(
        repo,
        txs,
        {} as never,
        new ChatExecutionRepository(),
        entitlement,
        undefined,
        undefined,
        business as never,
      );
      const batches = new ChatBatchService(
        txs,
        repo,
        confirmation,
        { resolveSessionContext: async () => auth } as never,
        entitlement,
      );
      const conversationId = randomUUID(),
        personalId = randomUUID();
      await pg.db.insert(chatConversations).values([
        { userId, id: conversationId, space: "organization", organizationId },
        { userId, id: personalId, space: "personal" },
      ]);
      const row = {
        ownerId: userId,
        organizationId,
        conversationId,
        action: "contract.draft" as const,
        values: {},
        origins: {},
        status: "pending" as const,
      };
      const [first, next, personal] = await pg.db
        .insert(chatTasks)
        .values([
          row,
          row,
          { ...row, conversationId: personalId, organizationId: null, action: "entry.create" },
        ])
        .returning({ id: chatTasks.id, revision: chatTasks.revision });
      if (!first || !next || !personal) throw Error();
      await batches.enqueue(auth, { conversationId, items: [first] });
      const claim = await batches.claimBatch();
      if (!claim) throw Error();
      const status = (action: "pause" | "resume", expectedVersion: number) =>
        subscriptions.changeStatus(
          platform,
          { organizationId, requestId: randomUUID(), expectedVersion, reason: "测试" },
          action,
        );
      await status("pause", 1);
      const confirm = (item: typeof next) =>
        confirmation.confirm(auth, { ...item, selected: [item.id], requestId: randomUUID() });
      await expect(confirm(next)).rejects.toMatchObject({ status: 403 });
      await expect(confirm(personal)).rejects.toMatchObject({ status: 403 });
      await expect(batches.enqueue(auth, { conversationId, items: [next] })).rejects.toMatchObject({
        status: 403,
      });
      await expect(confirm(first)).rejects.toMatchObject({ status: 409 });
      expect(await batches.runItem({ ...claim, items: [next] }, 0)).toBe(true);
      expect(await batches.runItem(claim, 0)).toBe(false);
      expect((await confirm(first)).taskId).toBe(first.id);
      expect(await pg.db.select().from(chatExecutions)).toHaveLength(1);
      expect(
        await pg.db.select().from(chatTasks).where(eq(chatTasks.status, "pending")),
      ).toHaveLength(2);
      await status("resume", 2);
      await pg.db.update(chatTasks).set({ revision: 2 }).where(eq(chatTasks.id, next.id));
      await expect(confirm(next)).rejects.toMatchObject({ status: 409 });
      expect(business.execute).toHaveBeenCalledTimes(1);
    });
  },
);
