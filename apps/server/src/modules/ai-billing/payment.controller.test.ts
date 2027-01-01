import { expect, it, vi } from "vitest";
import { login, TEST_PHONES } from "../../test/auth-test-helpers.js";
import { createTestApp } from "../../test/create-test-app.js";
import { PaymentService } from "./payment.service.js";
import { open } from "./subscription.test-fixture.js";

it("仅平台管理员可登记，拒绝非整数分和越权字段", async () => {
  const { app } = await createTestApp();
  try {
    const admin = (await login(app, TEST_PHONES.super)).accessToken;
    const owner = (await login(app, TEST_PHONES.owner)).accessToken;
    const payload = {
      organizationId: open.organizationId,
      subscriptionId: open.organizationId,
      requestId: "a",
      expectedVersion: 1,
      kind: "refund",
      reason: "退款",
      serviceEnd: "2026-02-28",
      businessDate: "2026-02-11",
      amountFen: "500",
    };
    const post = (token: string, extra = {}) =>
      app.inject({
        method: "POST",
        url: "/api/platform/ai-payments/record",
        headers: token ? { authorization: `Bearer ${token}` } : {},
        payload: { ...payload, ...extra },
      });
    const spy = vi.spyOn(app.get(PaymentService), "record").mockResolvedValue({} as never);
    expect((await post("")).statusCode).toBe(401);
    expect((await post(owner)).statusCode).toBe(403);
    expect((await post(admin, { amountFen: "1.2" })).statusCode).toBe(400);
    expect((await post(admin, { actorId: "x" })).statusCode).toBe(400);
    expect((await post(admin)).statusCode).toBe(200);
    expect(spy).toHaveBeenCalledTimes(1);
  } finally {
    await app.close();
  }
});
