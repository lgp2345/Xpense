import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { login, TEST_PHONES, testIds } from "../../test/auth-test-helpers.js";
import { createTestApp, type TestAppHarness } from "../../test/create-test-app.js";
import { QuotaService } from "./quota.service.js";

describe("额度读写权限", () => {
  let harness: TestAppHarness;
  let admin: string, member: string;
  beforeAll(async () => {
    harness = await createTestApp({ managerPermissions: ["ai_quotas:update"] });
    admin = (await login(harness.app, TEST_PHONES.manager)).accessToken;
    member = (await login(harness.app, TEST_PHONES.viewer)).accessToken;
  });
  afterAll(async () => {
    await harness?.app.close();
  });
  function request(action: string, token: string, payload?: object) {
    return harness.app.inject({
      url: `/api/ai-quotas/${action}`,
      method: payload ? "POST" : "GET",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      payload,
    });
  }
  it("未登录、无权限及越权参数分别拒绝", async () => {
    expect((await request("list", "")).statusCode).toBe(401);
    expect((await request("list", member)).statusCode).toBe(403);
    expect((await request("targets/list?action=batch_update", member)).statusCode).toBe(403);
    expect((await request("update", member, {})).statusCode).toBe(403);
  });
  it("拒绝提交平台上限，默认保留临时额度", async () => {
    const body = {
      userId: randomUUID(),
      periodId: randomUUID(),
      requestId: "update",
      expectedVersion: 0,
      duration: "longTerm",
      limit: "0",
    };
    const service = harness.app.get(QuotaService);
    const spy = vi.spyOn(service, "update").mockResolvedValueOnce({} as never);
    expect((await request("update", admin, { ...body, platformCap: "100" })).statusCode).toBe(400);
    expect((await request("update", admin, body)).statusCode).toBe(200);
    expect(spy.mock.calls[0]?.[1].keepTemporary).toBe(true);
  });
  it("仅批改角色不能读取全表、单改或绕过预览", async () => {
    const role = harness.state.roles.get(testIds.managerRole);
    if (!role) throw Error("缺少角色");
    role.permissions = ["ai_quotas:batch_update"];
    expect((await request("list", admin)).statusCode).toBe(403);
    expect((await request("update", admin, {})).statusCode).toBe(403);
    expect((await request("batch-preview", admin, { userIds: [] })).statusCode).toBe(400);
    expect(
      (
        await request("batch-update", admin, {
          requestId: "x",
          previewId: randomUUID(),
          limit: "1",
        })
      ).statusCode,
    ).toBe(400);
    expect((await request("batch-preview", member, {})).statusCode).toBe(403);
    expect((await request("batch-update", member, {})).statusCode).toBe(403);
  });
});
