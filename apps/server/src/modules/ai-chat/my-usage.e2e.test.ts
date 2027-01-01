import { expect, it } from "vitest";
import { login, TEST_PHONES } from "../../test/auth-test-helpers.js";
import { createTestApp } from "../../test/create-test-app.js";

it("本人用量需要认证，参数禁止传入他人身份和组织", async () => {
  const { app } = await createTestApp();
  try {
    const url = "/api/ai-usage/me?scope=personal";
    expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
    const { accessToken } = await login(app, TEST_PHONES.viewer);
    const headers = { authorization: `Bearer ${accessToken}` };
    for (const extra of ["&userId=another", "&organizationId=another", "&periodId=invalid"]) {
      expect((await app.inject({ method: "GET", url: url + extra, headers })).statusCode).toBe(400);
    }
    expect(
      (await app.inject({ method: "GET", url: "/api/ai-usage/me?scope=platform", headers }))
        .statusCode,
    ).toBe(403);
  } finally {
    await app.close();
  }
});
