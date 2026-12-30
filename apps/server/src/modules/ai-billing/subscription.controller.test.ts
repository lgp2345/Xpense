import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { login, TEST_PHONES } from "../../test/auth-test-helpers.js";
import { createTestApp, type TestAppHarness } from "../../test/create-test-app.js";
import { SubscriptionService } from "./subscription.service.js";
import { open } from "./subscription.test-fixture.js";

describe("平台订阅接口", () => {
  let harness: TestAppHarness;
  let admin: string, owner: string;
  beforeAll(async () => {
    harness = await createTestApp();
    admin = (await login(harness.app, TEST_PHONES.super)).accessToken;
    owner = (await login(harness.app, TEST_PHONES.owner)).accessToken;
  });
  afterAll(async () => {
    await harness?.app.close();
  });
  function post(token: string, body: object, action = "create") {
    return harness.app.inject({
      method: "POST",
      url: `/api/platform/ai-subscriptions/${action}`,
      payload: body,
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
  }
  it("拒绝未登录和组织管理者，拒绝客户端传入应收或更换操作模式", async () => {
    expect((await post("", open)).statusCode).toBe(401);
    expect((await post(owner, open)).statusCode).toBe(403);
    expect((await post(admin, { ...open, dueFen: "100" })).statusCode).toBe(400);
    expect((await post(admin, open, "renew")).statusCode).toBe(400);
  });
  it("超级管理员可登记实收", async () => {
    const spy = vi
      .spyOn(harness.app.get(SubscriptionService), "purchase")
      .mockRejectedValueOnce(new Error("不可暴露"))
      .mockResolvedValueOnce({} as never);
    expect((await post(admin, open)).statusCode).toBe(500);
    expect((await post(admin, open)).statusCode).toBe(200);
    expect(spy).toHaveBeenCalledTimes(2);
  });
  it("暂停必须给出原因", async () => {
    expect(
      (
        await post(
          admin,
          {
            organizationId: open.organizationId,
            requestId: "pause",
            expectedVersion: 1,
            reason: "  ",
          },
          "pause",
        )
      ).statusCode,
    ).toBe(400);
  });
});
