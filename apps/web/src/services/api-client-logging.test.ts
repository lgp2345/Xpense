import axios from "axios";
import MockAdapter from "axios-mock-adapter";
import { describe, expect, it, vi } from "vitest";
import { createApiClient } from "./api-client";

function harness() {
  const instance = axios.create();
  const mock = new MockAdapter(instance);
  const onError = vi.fn();
  const client = createApiClient({
    baseUrl: "/api",
    getAccessToken: () => null,
    instance,
    onError,
  });
  return { client, mock, onError, instance };
}
const failure = { code: "INTERNAL_ERROR", message: "private server detail", data: null };

describe("API failure correlation", () => {
  it("notifies once after retries and preserves the original message and final response id", async () => {
    const { client, mock, onError } = harness();
    mock.onGet("/api/test").replyOnce(500, failure, { "X-Request-Id": "first-id" });
    mock.onGet("/api/test").reply(500, failure, { "X-Request-Id": "final-id" });
    const error = await client
      .get("/test", { retry: { attempts: 1, baseDelayMs: 0 } })
      .catch((error: unknown) => error);
    expect(error).toMatchObject({
      status: 500,
      requestId: "final-id",
      message: "private server detail",
    });
    expect(onError).toHaveBeenCalledExactlyOnceWith(error);
  });

  it("keeps an expected missing refresh session quiet", async () => {
    const { client, mock, onError } = harness();
    mock
      .onPost("/api/auth/refresh")
      .reply(401, { code: "UNAUTHENTICATED", message: "未登录", data: null });
    await expect(
      client.post("/auth/refresh", undefined, { authFailure: "ignore", authRefresh: "ignore" }),
    ).rejects.toMatchObject({ status: 401 });
    expect(onError).not.toHaveBeenCalled();
  });

  it.each([200, 503])("preserves the server message for a %s error envelope", async (status) => {
    const { client, mock } = harness();
    mock.onPost("/api/test").reply(status, {
      code: "SERVICE_UNAVAILABLE",
      message: "数据库尚未就绪\n请检查连接状态",
      data: null,
    });
    await expect(client.post("/test")).rejects.toMatchObject({
      status,
      code: "SERVICE_UNAVAILABLE",
      message: "数据库尚未就绪\n请检查连接状态",
    });
  });

  it("does not notify when a retry succeeds", async () => {
    const { client, mock, onError } = harness();
    mock.onGet("/api/test").replyOnce(500, failure);
    mock.onGet("/api/test").reply(200, { code: "OK", message: "ok", data: 1 });
    await expect(client.get("/test", { retry: { attempts: 1, baseDelayMs: 0 } })).resolves.toBe(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it("does not invent response ids for network failures or notify cancellation", async () => {
    const { client, mock, onError } = harness();
    mock.onPost("/api/test").networkError();
    await expect(client.post("/test")).rejects.toMatchObject({ status: 0, requestId: undefined });
    expect(onError).toHaveBeenCalledTimes(1);
    onError.mockClear();
    const controller = new AbortController();
    controller.abort();
    await expect(client.get("/test", { signal: controller.signal })).rejects.toBeDefined();
    expect(onError).not.toHaveBeenCalled();
  });

  it("keeps expected business messages and discards malformed response ids", async () => {
    const { client, mock } = harness();
    mock
      .onPost("/api/test")
      .reply(
        400,
        { code: "VALIDATION_FAILED", message: "名称不能为空", data: null },
        { "X-Request-Id": "bad id" },
      );
    await expect(client.post("/test")).rejects.toMatchObject({
      message: "名称不能为空",
      requestId: undefined,
    });
  });
});

it.each([
  ["header", "body", "header"],
  ["bad id", "body", "body"],
  ["bad id", "bad id", "legacy"],
])("优先使用有效追踪编号 %s / %s", async (header, body, expected) => {
  const { client, mock } = harness();
  mock
    .onPost("/api/test")
    .reply(500, { ...failure, traceId: body }, { "X-Trace-Id": header, "X-Request-Id": "legacy" });
  await expect(client.post("/test")).rejects.toMatchObject({ requestId: expected });
});

it("流已返回 200 后失败时只通知一次，并使用响应追踪编号", async () => {
  const { client, onError, instance } = harness();
  const { createAiChatApi } = await import("./ai-chat-api");
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"type":"end","status":"failed"}\n'));
      controller.close();
    },
  });
  instance.interceptors.request.use((config) => ({
    ...config,
    adapter: async () => ({
      config,
      status: 200,
      statusText: "OK",
      data: stream,
      headers: { "content-type": "application/x-ndjson", "x-trace-id": "stream-trace" },
    }),
  }));
  await createAiChatApi(client).send({} as never, new AbortController().signal, vi.fn());
  expect(onError).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ requestId: "stream-trace", status: 200 }),
  );
});
it("预览失败反馈不携带模板和二进制，取消不通知", async () => {
  const { client, mock, onError } = harness();
  mock.onPost().reply(503, new Blob(["%PDF-private-marker"]));
  await expect(client.postPdf("/print/preview", { field: "private-marker" })).rejects.toMatchObject(
    { status: 503 },
  );
  expect(JSON.stringify(onError.mock.calls)).not.toContain("private-marker");
  await expect(
    client.postPdf("/print/preview", {}, { signal: AbortSignal.abort() }),
  ).rejects.toMatchObject({ code: "ERR_CANCELED" });
  expect(onError).toHaveBeenCalledTimes(1);
});
