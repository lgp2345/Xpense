import { expect, it } from "vitest";
import { login, TEST_PHONES } from "../../test/auth-test-helpers.js";
import { createTestApp } from "../../test/create-test-app.js";

it.each([
  ["ai_usage:read", "list", "details/list"],
  ["ai_usage:details", "details/list", "list"],
] as const)("仅有 %s 时不能访问另一接口", async (permission, allowed, denied) => {
  const { app } = await createTestApp({ managerPermissions: [permission] });
  try {
    const { accessToken } = await login(app, TEST_PHONES.manager);
    const get = (path: string) =>
      app.inject({
        method: "GET",
        url: "/api/ai-usage/" + path,
        headers: { authorization: `Bearer ${accessToken}` },
      });
    expect((await get(denied)).statusCode).toBe(403);
    for (const params of [
      "?pageSize=101",
      "?organizationId=other",
      "?from=2027-02-30",
      "?from=2027-04-30&to=2027-04-01",
    ]) {
      expect((await get(allowed + params)).statusCode).toBe(400);
    }
  } finally {
    await app.close();
  }
});
