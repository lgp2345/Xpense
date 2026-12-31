import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import {
  aiModelCalls,
  aiPaymentEvents,
  aiSubscriptions,
  aiUsageDays,
  auditLogs,
  chatConversations,
  chatMessages,
  organizations,
  users,
} from "../../db/schema.js";
import { login, TEST_PHONES, testIds } from "../../test/auth-test-helpers.js";
import { createTestApp } from "../../test/create-test-app.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { ChatGenerationService } from "../ai-chat/chat-generation.service.js";
import { CHAT_MODEL, type ChatModel } from "../ai-chat/chat-model.js";
import { normalizeUsage } from "../ai-chat/model-usage.js";
import { localDateAt } from "./period.rules.js";
import { billingTestUrl, open, platform } from "./subscription.test-fixture.js";

it.skipIf(!billingTestUrl).each([true, false])(
  "升级旧库 %s，平台开通、重放、暂停和跨组织用量隔离",
  async (legacy) => {
    if (!billingTestUrl) throw Error();
    await withRentalPostgres(billingTestUrl, async (pg) => {
      await pg.applyMigrations(legacy ? "20261213045251_chat_trace" : false);
      const userId = testIds.superUser,
        organizationId = testIds.organization,
        conversationId = randomUUID();
      await pg.db
        .insert(users)
        .values({ id: userId, username: "admin", passwordHash: "unused", isSuperAdmin: true });
      await pg.db.insert(organizations).values(
        [organizationId, testIds.otherOrganization].map((id) => ({
          id,
          name: id === organizationId ? "华南 Xpense" : "北方组织",
          createdByUserId: userId,
        })),
      );
      await pg.db
        .insert(chatConversations)
        .values({ id: conversationId, userId, space: "personal" });
      if (legacy) await pg.applyMigrations();
      expect(await pg.db.select().from(aiSubscriptions)).toHaveLength(0);
      const { app } = await createTestApp({ billingDb: pg.db });
      try {
        const { accessToken } = await login(app, TEST_PHONES.super);
        const post = (action: string, payload: object) =>
          app.inject({
            method: "POST",
            url: "/api/platform/ai-subscriptions/" + action,
            headers: { authorization: "Bearer " + accessToken },
            payload,
          });
        const date = localDateAt(new Date(), "Asia/Shanghai");
        const purchase = { ...open, organizationId, startLocalDate: date, paidOn: date };
        const generation = app.get(ChatGenerationService);
        const model = app.get<ChatModel>(CHAT_MODEL);
        vi.spyOn(model, "ready").mockImplementation(() => {});
        const stream = vi
          .spyOn(model, "stream")
          .mockImplementation(async function* (_messages, _signal, meter) {
            for (const round of [0, 1]) {
              await meter?.begin?.(round, "test", "test");
              await meter?.usage(round, normalizeUsage({ total_tokens: 2000 }));
            }
            yield "完成";
          });
        const events: unknown[] = [];
        const request = randomUUID();
        const run = (org: string, id = request) =>
          generation.run(
            { ...platform, userId, organizationId: org, accessScope: "organization" },
            { space: "personal", text: "你好", conversationId, clientRequestId: id },
            new AbortController().signal,
            (event) => events.push(event),
          );
        await expect(run(organizationId)).rejects.toMatchObject({ status: 403 });
        expect(events).toEqual([]);
        expect(await pg.db.select().from(chatMessages)).toHaveLength(0);
        for (const attempt of [purchase, purchase]) {
          const r = await post("create", attempt);
          expect(r.statusCode, r.payload).toBe(200);
        }
        await run(organizationId);
        await run(organizationId);
        expect(stream).toHaveBeenCalledTimes(1);
        await expect(run(testIds.otherOrganization, randomUUID())).rejects.toMatchObject({
          status: 403,
        });
        expect(
          (
            await post("pause", {
              organizationId,
              expectedVersion: 1,
              requestId: randomUUID(),
              reason: "测试暂停",
            })
          ).statusCode,
        ).toBe(200);
        await expect(run(organizationId, randomUUID())).rejects.toMatchObject({ status: 403 });
        await run(organizationId);
        expect(await pg.db.select().from(aiUsageDays)).toMatchObject([
          { organizationId, messages: 1, calls: 2, tokens: 4000n },
        ]);
        expect(await pg.db.select().from(aiPaymentEvents)).toHaveLength(1);
        expect(await pg.db.select().from(aiModelCalls)).toHaveLength(2);
        const platformApi = async (path: string, payload?: object) => {
          const response = await app.inject({
            method: payload ? "POST" : "GET",
            url: `/api/platform/${path}`,
            headers: { authorization: `Bearer ${accessToken}` },
            ...(payload ? { payload } : {}),
          });
          expect(response.statusCode, response.payload).toBe(200);
          return response.json().data;
        };
        for (const keyword of ["南 xp", organizationId]) {
          const query = new URLSearchParams({ keyword }).toString();
          for (const endpoint of [
            "ai-subscriptions/list",
            "ai-payments/list",
            "ai-reports/usage/list",
          ]) {
            expect(await platformApi(`${endpoint}?${query}`)).toMatchObject({
              total: 1,
              items: [{ organizationId }],
            });
          }
          expect(await platformApi(`ai-reports/overview?${query}`)).toMatchObject({
            tokens: "4000",
            receipts: "270.00",
          });
          expect(
            await platformApi(`ai-calls/list?${query}&pageSize=1&status=pending`),
          ).toMatchObject({
            total: 2,
            items: [{ organizationId }],
          });
        }
        for (const path of [
          "ai-subscriptions/list",
          "ai-payments/list",
          "ai-reports/usage/list",
          "ai-calls/list",
        ]) {
          expect((await platformApi(`${path}?keyword=%25`)).total).toBe(0);
        }
        expect((await platformApi("ai-reports/overview?keyword=unknown")).tokens).toBe("0");
        const calls = await platformApi(
          `ai-calls/list?organizationId=${organizationId}&status=pending&model=test&from=${date}&to=${date}`,
        );
        expect(calls.total).toBe(2);
        expect((await platformApi("ai-calls/list?scope=platform")).total).toBe(0);
        expect(
          (await platformApi(`ai-calls/list?organizationId=${testIds.otherOrganization}`)).total,
        ).toBe(0);
        const summary = () => platformApi("ai-reports/overview");
        expect(await summary()).toMatchObject({
          receipts: "270.00",
          tokens: "4000",
          pendingCount: 2,
          calculatedCost: null,
        });
        const { id, version } = calls.items[0];
        const close = {
          requestId: randomUUID(),
          items: [{ id, version }],
          reason: "无法取得用量凭证",
        };
        const closed = await platformApi("ai-calls/close", close);
        expect(closed.items[0].updated).toBe(true);
        expect(await platformApi("ai-calls/close", close)).toEqual(closed);
        const [order] = await pg.db.select().from(aiSubscriptions);
        const refund = {
          requestId: randomUUID(),
          organizationId,
          subscriptionId: order?.id,
          kind: "refund",
          amountFen: "12000",
          businessDate: date,
          serviceEnd: date,
          expectedVersion: 1,
          reason: "线下退款",
        };
        const result = await platformApi("ai-payments/record", refund);
        await platformApi("ai-payments/record", {
          ...refund,
          requestId: randomUUID(),
          expectedVersion: 2,
          kind: "correct-refund",
          originalEventId: result.paymentId,
          amountFen: "10000",
        });
        expect((await platformApi("ai-payments/list")).items[0]).toMatchObject({
          refundedFen: "10000",
          refundableFen: "17000",
        });
        expect(await summary()).toMatchObject({
          receipts: "270.00",
          refunds: "100.00",
          revenue: "170.00",
          tokens: "4000",
          pendingCount: 1,
          unavailableCount: 1,
        });
        expect((await pg.db.select().from(auditLogs)).length).toBeGreaterThanOrEqual(2);
      } finally {
        await app.close();
      }
    });
  },
  45000,
);
