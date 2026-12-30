import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { expect, it } from "vitest";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { chatConversations } from "../../db/schema/ai-chat.js";
import { aiModelCalls } from "../../db/schema.js";
import { rentalTestDatabaseUrl } from "../../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { CommandRepository } from "../ai-billing/command.repository.js";
import { EntitlementRepository } from "../ai-billing/entitlement.repository.js";
import { EntitlementService } from "../ai-billing/entitlement.service.js";
import { MeteringService } from "../ai-billing/metering.service.js";
import { PriceService } from "../ai-billing/price.service.js";
import { SubscriptionRepository } from "../ai-billing/subscription.repository.js";
import { AiChatRepository } from "./ai-chat.repository.js";
import { ChatGenerationRepository } from "./chat-generation.repository.js";
import { ChatGenerationService } from "./chat-generation.service.js";
import { ChatStreamController } from "./chat-stream.controller.js";
import { normalizeUsage } from "./model-usage.js";

const url = rentalTestDatabaseUrl(process.env);
it.skipIf(!url).each(["user_stop", "disconnect"])(
  "流中止 %s 按原因保留或隐藏半截正文，隔离历史读取",
  async (reason) => {
    if (!url) throw Error("缺少本地 PostgreSQL");
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations();
      const userId = randomUUID(),
        conversationId = randomUUID(),
        clientRequestId = randomUUID();
      await pg.client`INSERT INTO users (id,username,password_hash,is_super_admin) VALUES (${userId},'chat-stream-test','unused',true)`;
      await pg.db
        .insert(chatConversations)
        .values({ id: conversationId, userId, space: "personal" });
      const ctx: SessionAuthContext = {
        userId,
        sessionId: randomUUID(),
        isSuperAdmin: true,
        permissions: [],
        accessScope: "platform",
        organizationId: null,
      };
      const db = new DatabaseTransactionService(pg.db);
      const generation = new ChatGenerationService(
        new DatabaseTransactionService(pg.db),
        new ChatGenerationRepository(pg.db),
        {
          ready() {},
          async *stream(_history, signal, meter) {
            await meter?.begin?.(0, "test", "test");
            await meter?.usage(0, normalizeUsage({ total_tokens: 3200 }));
            yield "保留这段";
            if (!signal.aborted)
              await new Promise<void>((resolve) =>
                signal.addEventListener("abort", () => resolve(), { once: true }),
              );
          },
          async *streamWithTools() {},
        },
        {
          async createOptions() {
            throw new Error("个人会话不能调用租赁工具");
          },
        },
        new MeteringService(
          db,
          new PriceService(db, new CommandRepository(), {} as never),
          new EntitlementService(new EntitlementRepository(), new SubscriptionRepository()),
        ),
      );
      const controller = new ChatStreamController(generation);
      const saved = Promise.withResolvers<void>();
      const server = createServer((_req, res) => {
        void controller
          .send(ctx, { space: "personal", conversationId, clientRequestId, text: "问题" }, res)
          .then(saved.resolve, saved.reject);
      });
      try {
        await new Promise<void>((resolve, reject) => {
          server.once("error", reject);
          server.listen(0, "127.0.0.1", resolve);
        });
        const address = server.address();
        if (!address || typeof address === "string") throw Error("测试端口不可用");
        const disconnected = new AbortController();
        const response = await fetch(`http://127.0.0.1:${address.port}`, {
          method: "POST",
          signal: disconnected.signal,
        });
        const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
        if (!reader) throw Error("缺少响应流");
        let received = "";
        while (!received.includes("保留这段")) {
          const chunk = await reader.read();
          if (chunk.done) throw Error("首块未到达");
          received += chunk.value;
        }
        const scope = { userId, space: "personal" as const, organizationId: null };
        if (reason === "user_stop") {
          await expect(
            generation.stopGeneration(
              { ...scope, userId: randomUUID() },
              conversationId,
              clientRequestId,
            ),
          ).rejects.toMatchObject({ status: 404 });
          await expect(
            generation.stopGeneration(scope, conversationId, randomUUID()),
          ).rejects.toMatchObject({ status: 404 });
          await generation.stopGeneration(scope, conversationId, clientRequestId);
        }
        disconnected.abort();
        await saved.promise;
        expect(await pg.db.select().from(aiModelCalls)).toMatchObject([
          { tokens: 3200n, outcome: "interrupted" },
        ]);
        const repo = new AiChatRepository(pg.db);
        const owner = { userId, space: "personal" as const, organizationId: null };
        const query = { space: owner.space, conversationId, pageSize: 30 };
        const { items } = await repo.history(owner, query, ctx);
        expect(items.map((m) => [m.status, m.content])).toEqual([
          ["completed", "问题"],
          ...(reason === "user_stop" ? [["interrupted", "保留这段"]] : []),
        ]);
        for (const other of [
          { ...owner, userId: randomUUID() },
          { ...owner, space: "platform" as const },
        ])
          await expect(repo.history(other, query, ctx)).rejects.toMatchObject({ status: 404 });
      } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  },
  30000,
);
