import { expect, it, vi } from "vitest";
import { createTestApp } from "../../test/create-test-app.js";
import { OperationWriter } from "./operation-writer.js";

it("登录提交后记录一次，未通过验证的登录匿名记为失败", async () => {
  const { app } = await createTestApp();
  try {
    const enqueue = vi.spyOn(app.get(OperationWriter), "enqueueOutcome");
    const payload = {
      phone: "13800000001",
      captchaId: "test-captcha-id",
      captchaText: "test",
      password: "password",
      clientType: "web_pc",
    };
    const login = (body: typeof payload) =>
      app.inject({ method: "POST", url: "/api/auth/login", payload: body });
    expect((await login(payload)).statusCode).toBe(200);
    expect(enqueue).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ action: "auth.login.succeeded", result: "succeeded" }),
    );
    enqueue.mockClear();
    expect((await login({ ...payload, captchaText: "wrong" })).statusCode).toBe(401);
    expect(enqueue).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ action: "auth.login.failed", result: "failed" }),
    );
    expect(enqueue.mock.calls[0]?.[0].actorUserId).toBeUndefined();
  } finally {
    await app.close();
  }
});
