import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { login, TEST_PHONES } from "../../test/auth-test-helpers.js";
import { createTestApp } from "../../test/create-test-app.js";
import { AiChatRepository } from "./ai-chat.repository.js";

it("requires authentication, scopes reads and validates create input", async () => {
  const { app } = await createTestApp();
  try {
    const path = "/api/ai-chat/conversations/list";
    expect((await app.inject({ method: "GET", url: `${path}?space=personal` })).statusCode).toBe(
      401,
    );
    const { accessToken } = await login(app, TEST_PHONES.viewer);
    const headers = { authorization: `Bearer ${accessToken}` };
    expect(
      (await app.inject({ method: "GET", url: `${path}?space=platform`, headers })).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/ai-chat/conversations/create",
          headers,
          payload: { space: "personal", userId: "other" },
        })
      ).statusCode,
    ).toBe(400);
    const list = vi
      .spyOn(app.get(AiChatRepository), "list")
      .mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 30 });
    expect(
      (await app.inject({ method: "GET", url: `${path}?space=personal`, headers })).json().data
        .items,
    ).toEqual([]);
    expect(list.mock.calls[0]?.[0]).toMatchObject({
      space: "personal",
      organizationId: null,
      userId: expect.any(String),
    });
  } finally {
    await app.close();
  }
});

it("keeps database diagnostics out of chat responses", async () => {
  const { app } = await createTestApp();
  try {
    const { accessToken } = await login(app, TEST_PHONES.viewer);
    vi.spyOn(app.get(AiChatRepository), "list").mockRejectedValue(
      new Error("private-message-from-driver"),
    );
    const res = await app.inject({
      method: "GET",
      url: "/api/ai-chat/conversations/list?space=personal",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain("private-message-from-driver");
  } finally {
    await app.close();
  }
});

it("passes the current organization identity to history access checks", async () => {
  const { app } = await createTestApp();
  try {
    const { accessToken } = await login(app, TEST_PHONES.viewer);
    const history = vi.spyOn(app.get(AiChatRepository), "history").mockResolvedValue({
      items: [
        {
          id: randomUUID(),
          sequence: 2,
          clientRequestId: randomUUID(),
          role: "assistant",
          status: "completed",
          content: "受限金额：100",
        },
      ],
      beforeSequence: null,
    });
    const response = await app.inject({
      method: "GET",
      url: `/api/ai-chat/messages/list?space=organization&conversationId=${randomUUID()}`,
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(response.statusCode).toBe(200);
    expect(history.mock.calls[0]?.[2]).toMatchObject({
      userId: expect.any(String),
      organizationId: expect.any(String),
      permissions: expect.any(Array),
      isSuperAdmin: false,
    });
  } finally {
    await app.close();
  }
});
