import { randomUUID } from "node:crypto";
import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";
import { chatConversations, chatMessages } from "./schema/ai-chat.js";

it("registers both chat tables", () =>
  expect([chatConversations, chatMessages].map((t) => getTableName(t))).toEqual([
    "chat_conversations",
    "chat_messages",
  ]));
const url = rentalTestDatabaseUrl(process.env);
describe.skipIf(!url)("chat constraints", () => {
  it("allows parallel conversations while enforcing order and one active run per thread", async () => {
    if (!url) throw Error("缺少测试库");
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations();
      const user = randomUUID();
      await pg.client`INSERT INTO users(id,username,password_hash) VALUES (${user},'chat-test','unused')`;
      const create = () =>
        pg.db.insert(chatConversations).values({ userId: user, space: "personal" }).returning();
      const [a] = await create(),
        [b] = await create();
      if (!a || !b) throw new Error("测试会话创建失败");
      const row = {
        conversationId: a.id,
        role: "assistant" as const,
        status: "generating" as const,
        sequence: 1,
        clientRequestId: randomUUID(),
      };
      await pg.db.insert(chatMessages).values(row);
      await expect(
        pg.db.insert(chatMessages).values({ ...row, sequence: 2, clientRequestId: randomUUID() }),
      ).rejects.toThrow();
      await pg.db.insert(chatMessages).values({ ...row, conversationId: b.id });
      await expect(
        pg.db.insert(chatMessages).values({ ...row, sequence: 2, status: "completed" }),
      ).rejects.toThrow();
      await expect(
        pg.db.insert(chatConversations).values({ userId: user, space: "organization" }),
      ).rejects.toThrow();
    });
  });
});
