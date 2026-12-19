import { expect, it, vi } from "vitest";
import { ChatTraceService, summarizeTrace } from "./chat-trace.service.js";

it("普通用户在查询日志前拒绝", async () => {
  const select = vi.fn();
  await expect(
    new ChatTraceService({ select } as never).getTraceSummary(
      { isSuperAdmin: false } as never,
      {} as never,
    ),
  ).rejects.toMatchObject({ status: 403 });
  expect(select).not.toHaveBeenCalled();
});
it("无采集指标保持空值，响应无原始输入和输出", () => {
  const trace = summarizeTrace("id", [
    {
      category: "ai",
      durationMs: 7,
      inputTokens: null,
      outputTokens: null,
      isError: false,
      request: "private",
      response: "private",
    } as never,
  ]);
  expect(JSON.stringify(trace)).not.toContain("private");
  expect(trace.inputTokens).toBeNull();
  expect(trace.outputTokens).toBeNull();
});

import { randomUUID } from "node:crypto";
import { login, TEST_PHONES } from "../../test/auth-test-helpers.js";
import { createTestApp } from "../../test/create-test-app.js";

it("普通账号直接请求调试摘要返回 403", async () => {
  const { app } = await createTestApp();
  try {
    const { accessToken } = await login(app, TEST_PHONES.viewer);
    const response = await app.inject({
      method: "GET",
      url: `/api/ai-chat/tasks/trace?space=organization&messageId=${randomUUID()}`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(response.statusCode).toBe(403);
  } finally {
    await app.close();
  }
});
