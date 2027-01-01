import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { login, TEST_PHONES } from "../../test/auth-test-helpers.js";
import { createTestApp } from "../../test/create-test-app.js";
import { scopeNotice } from "./chat-tool-scope.js";

it("文字确认无写入权限，按钮授权接口需要登录", async () => {
  const { app } = await createTestApp();
  try {
    expect(scopeNotice("确认")).toContain("按钮");
    expect(
      (await app.inject({ method: "POST", url: "/api/ai-chat/tasks/confirm", payload: {} }))
        .statusCode,
    ).toBe(401);
  } finally {
    await app.close();
  }
});

it("公开确认接口不接受客户端伪造的已入队凭据", async () => {
  const { app } = await createTestApp();
  try {
    const { accessToken } = await login(app, TEST_PHONES.viewer);
    const id = randomUUID();
    const response = await app.inject({
      method: "POST",
      url: "/api/ai-chat/tasks/confirm",
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { id, requestId: randomUUID(), selected: [id], revision: 1, queued: true },
    });
    expect(response.statusCode).toBe(400);
  } finally {
    await app.close();
  }
});
