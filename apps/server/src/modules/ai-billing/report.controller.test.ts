import { expect, it, vi } from "vitest";
import { login, TEST_PHONES } from "../../test/auth-test-helpers.js";
import { createTestApp } from "../../test/create-test-app.js";
import { ReportService } from "./report.service.js";

it("拒绝普通成员、反向日期和混合范围", async () => {
  const { app } = await createTestApp();
  try {
    const admin = (await login(app, TEST_PHONES.super)).accessToken,
      owner = (await login(app, TEST_PHONES.owner)).accessToken;
    const get = (token: string, path = "ai-reports/overview") =>
      app.inject({
        method: "GET",
        url: `/api/platform/${path}`,
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
    vi.spyOn(app.get(ReportService), "overview").mockResolvedValue({} as never);
    expect((await get("")).statusCode).toBe(401);
    expect((await get(owner)).statusCode).toBe(403);
    expect((await get(admin, "ai-calls/list?from=2026-02-01&to=2026-01-01")).statusCode).toBe(400);
    expect(
      (
        await get(
          admin,
          "ai-reports/usage/list?scope=platform&organizationId=00000000-0000-4000-8000-000000000001",
        )
      ).statusCode,
    ).toBe(400);
    expect((await get(admin, "ai-reports/overview?scope=platform&keyword=abc")).statusCode).toBe(
      400,
    );
    expect((await get(admin)).statusCode).toBe(200);
  } finally {
    await app.close();
  }
});
