import { expect, it } from "vitest";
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
