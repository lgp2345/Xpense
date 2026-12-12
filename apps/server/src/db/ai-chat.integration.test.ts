import { randomUUID } from "node:crypto";
import type { ChatMessageStatus, PermissionKey } from "@xpense/shared";
import { eq, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { SessionAuthContext } from "../common/auth/session-auth-context.js";
import { AiChatRepository } from "../modules/ai-chat/ai-chat.repository.js";
import { ChatGenerationRepository } from "../modules/ai-chat/chat-generation.repository.js";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";
import { chatConversations, chatMessages } from "./schema/ai-chat.js";
import { organizations } from "./schema/identity.js";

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
      const [legacyMessage] = await pg.db.insert(chatMessages).values(row).returning({
        id: chatMessages.id,
        requiredPermissions: chatMessages.requiredPermissions,
        containsContact: chatMessages.containsContact,
        selection: chatMessages.selection,
      });
      expect(legacyMessage).toMatchObject({
        requiredPermissions: [],
        containsContact: false,
        selection: null,
      });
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

describe.skipIf(!url)("chat reply access dependencies", () => {
  it("accumulates dependencies only while generating and redacts each restricted status", async () => {
    if (!url) throw Error("缺少测试库");
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations();
      const userId = randomUUID();
      const organizationId = randomUUID();
      const conversationId = randomUUID();
      await pg.client`INSERT INTO users(id,username,password_hash) VALUES (${userId},'chat-access-test','unused')`;
      await pg.db.insert(organizations).values({
        id: organizationId,
        name: `chat-access-${organizationId}`,
        createdByUserId: userId,
      });
      await pg.db.insert(chatConversations).values({
        id: conversationId,
        userId,
        space: "organization",
        organizationId,
      });

      const messageValues: Array<{
        sequence: number;
        status: ChatMessageStatus;
        content: string;
        requiredPermissions?: PermissionKey[];
        selection?: object | null;
      }> = [
        { sequence: 1, status: "completed" as const, content: "旧消息" },
        {
          sequence: 2,
          status: "completed" as const,
          content: "合同回复",
          requiredPermissions: ["rental_contracts:read"],
        },
        {
          sequence: 3,
          status: "completed" as const,
          content: "账单金额",
          requiredPermissions: ["rental_contracts:read", "rental_bills:read"],
        },
        {
          sequence: 4,
          status: "failed" as const,
          content: "失败前的金额",
          requiredPermissions: ["rental_contracts:read", "rental_bills:read"],
        },
        {
          sequence: 5,
          status: "interrupted" as const,
          content: "中断前的金额",
          requiredPermissions: ["rental_contracts:read", "rental_bills:read"],
        },
        {
          sequence: 6,
          status: "generating" as const,
          content: "",
        },
      ];
      const inserted = await pg.db
        .insert(chatMessages)
        .values(
          messageValues.map((message) => ({
            conversationId,
            clientRequestId: randomUUID(),
            role: "assistant" as const,
            ...message,
          })),
        )
        .returning({
          id: chatMessages.id,
          sequence: chatMessages.sequence,
        });
      const generating = inserted.find((message) => message.sequence === 6);
      if (!generating) throw Error("缺少生成中的助手回复");

      const generationRepository = new ChatGenerationRepository(pg.db);
      const selection = {
        kind: "space",
        candidates: [{ propertyId: randomUUID(), spaceId: randomUUID(), path: ["A 栋", "302"] }],
      };
      await generationRepository.recordReplyAccess(
        generating.id,
        {
          requiredPermissions: ["rental_contracts:read", "rental_bills:read"],
          containsContact: false,
        },
        selection,
      );
      await generationRepository.recordReplyAccess(generating.id, {
        requiredPermissions: ["rental_contracts:read"],
        containsContact: true,
      });
      await generationRepository.recordReplyAccess(generating.id, {
        requiredPermissions: ["rental_contracts:read"],
        containsContact: false,
      });
      const [stored] = await pg.db
        .select({
          requiredPermissions: chatMessages.requiredPermissions,
          containsContact: chatMessages.containsContact,
          selection: chatMessages.selection,
        })
        .from(chatMessages)
        .where(eq(chatMessages.id, generating.id));
      expect(stored).toEqual({
        requiredPermissions: ["rental_bills:read", "rental_contracts:read"],
        containsContact: true,
        selection,
      });

      const repository = new AiChatRepository(pg.db);
      const owner = { userId, space: "organization" as const, organizationId };
      const input = { space: owner.space, conversationId, pageSize: 30 };
      const viewer: SessionAuthContext = {
        userId,
        sessionId: randomUUID(),
        organizationId,
        isSuperAdmin: false,
        permissions: ["rental_contracts:read"],
        accessScope: "organization",
      };
      const history = await repository.history(owner, input, viewer);
      expect(history.items.map(({ content, status }) => [status, content])).toEqual([
        ["completed", "旧消息"],
        ["completed", "合同回复"],
        ["completed", "当前无权查看"],
        ["failed", "当前无权查看"],
        ["interrupted", "当前无权查看"],
        ["generating", "当前无权查看"],
      ]);
      expect(Object.keys(history.items[2] ?? {}).sort()).toEqual(
        ["clientRequestId", "content", "id", "role", "sequence", "status"].sort(),
      );

      await generationRepository.recordReplyAccess(
        generating.id,
        { requiredPermissions: [], containsContact: false },
        null,
      );
      const [cleared] = await pg.db
        .select({ selection: chatMessages.selection })
        .from(chatMessages)
        .where(eq(chatMessages.id, generating.id));
      expect(cleared?.selection).toBeNull();

      const superAdmin: SessionAuthContext = {
        ...viewer,
        isSuperAdmin: true,
        permissions: [],
      };
      expect((await repository.history(owner, input, superAdmin)).items[2]?.content).toBe(
        "账单金额",
      );

      const latestPage = await repository.history(owner, { ...input, pageSize: 2 }, viewer);
      expect(latestPage.items.map(({ sequence, content }) => [sequence, content])).toEqual([
        [5, "当前无权查看"],
        [6, "当前无权查看"],
      ]);
      expect(latestPage.beforeSequence).toBe(5);
      const previousPage = await repository.history(
        owner,
        { ...input, pageSize: 2, beforeSequence: latestPage.beforeSequence ?? undefined },
        viewer,
      );
      expect(previousPage.items.map(({ sequence, content }) => [sequence, content])).toEqual([
        [3, "当前无权查看"],
        [4, "当前无权查看"],
      ]);
      expect(previousPage.beforeSequence).toBe(3);
      const oldestPage = await repository.history(
        owner,
        { ...input, pageSize: 2, beforeSequence: previousPage.beforeSequence ?? undefined },
        viewer,
      );
      expect(oldestPage.items.map(({ sequence, content }) => [sequence, content])).toEqual([
        [1, "旧消息"],
        [2, "合同回复"],
      ]);
      expect(oldestPage.beforeSequence).toBeNull();

      await generationRepository.save(generating.id, "部分账单金额", "interrupted");
      await expect(
        generationRepository.recordReplyAccess(generating.id, {
          requiredPermissions: ["rental_bills:generate"],
          containsContact: false,
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect((await repository.history(owner, input, viewer)).items[5]?.content).toBe(
        "当前无权查看",
      );
    });
  });
});

it.skipIf(!url)("个人会话首次租赁绑定组织，跨组织不可见，撤权后分页问题和标题受保护", async () => {
  if (!url) throw Error("缺少测试库");
  await withRentalPostgres(url, async (pg) => {
    await pg.applyMigrations();
    const userId = randomUUID(),
      organizationId = randomUUID(),
      conversationId = randomUUID();
    await pg.client`INSERT INTO users(id,username,password_hash) VALUES (${userId},'scope-test','unused')`;
    await pg.db
      .insert(organizations)
      .values({ id: organizationId, name: "会话测试", createdByUserId: userId });
    const owner = {
      userId,
      space: "personal" as const,
      organizationId: null,
      activeOrganizationId: organizationId,
      viewer: { isSuperAdmin: false, permissions: [] },
    };
    const repository = new AiChatRepository(pg.db),
      generation = new ChatGenerationRepository(pg.db);
    await repository.create(owner, conversationId);
    const input = {
      space: owner.space,
      conversationId,
      clientRequestId: randomUUID(),
      text: "查询上次合同",
    };
    const run = await pg.db.transaction((tx) => generation.reserve(tx, owner, input));
    await generation.bindOrganization(owner, conversationId, run.message.id);
    const other = { ...owner, activeOrganizationId: randomUUID() };
    await expect(repository.find(pg.db, other, conversationId)).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      generation.bindOrganization(other, conversationId, run.message.id),
    ).rejects.toThrow();
    await generation.recordReplyAccess(run.message.id, {
      requiredPermissions: ["rental_contracts:read"],
      containsContact: false,
    });
    await generation.save(run.message.id, "合同内容", "interrupted");
    const granted = { ...owner, viewer: { isSuperAdmin: true, permissions: [] } };
    const retry = (id: string, viewer: typeof owner) =>
      pg.db.transaction((tx) =>
        generation.reserve(tx, viewer, {
          space: owner.space,
          conversationId,
          clientRequestId: randomUUID(),
          retryMessageId: id,
        }),
      );
    const again = await retry(run.message.id, granted);
    await generation.save(again.message.id, "", "failed");
    await expect(retry(again.message.id, owner)).rejects.toMatchObject({ status: 404 });
    expect((await repository.create(granted, conversationId)).title).toBe(input.text);
    expect((await repository.create(owner, conversationId)).title).toBe("当前无权查看");
    const page = { space: owner.space, page: 1, pageSize: 1 };
    expect((await repository.list(other, page)).total).toBe(0);
    expect((await repository.list(owner, page)).items[0]?.title).toBe("当前无权查看");
    expect(
      (
        await repository.history(
          owner,
          { ...page, conversationId, beforeSequence: 2 },
          owner.viewer,
        )
      ).items[0]?.content,
    ).toBe("当前无权查看");
  });
});
