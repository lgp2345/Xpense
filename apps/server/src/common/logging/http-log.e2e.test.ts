import { EventEmitter } from "node:events";
import { Logger } from "@nestjs/common";
import { afterEach, expect, it, vi } from "vitest";
import { parseLoggingConfig } from "../../config/logging-config.js";
import { requestContext } from "../request-context/request-context.js";
import {
  observeHttp,
  recordHttpFailure,
  recordHttpResponse,
  recordStreamOutcome,
} from "./http-log.js";

afterEach(() => vi.restoreAllMocks());
function start(url: string, statusCode = 200) {
  const reply = Object.assign(new EventEmitter(), { statusCode, writableFinished: false });
  requestContext.run("test", () =>
    observeHttp(
      { url, method: "GET", route: { path: url } } as never,
      reply as never,
      parseLoggingConfig({}, "api"),
    ),
  );
  return reply;
}
it("流返回 200 后失败只结算一次", () => {
  const error = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
  const reply = start("/api/ai-chat/messages/send");
  recordStreamOutcome(reply, "failed");
  reply.emit("finish");
  reply.emit("close");
  expect(error).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ exceptional: true, outcome: "failed", statusCode: 200 }),
  );
});
it("提前断开记为取消，正常排除路径仍保留错误", () => {
  const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
  const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
  start("/api/platform/logs/list").emit("finish");
  start("/api/platform/logs/list", 403).emit("finish");
  start("/api/platform/logs-other").emit("finish");
  start("/api/test").emit("close");
  expect(log).toHaveBeenCalledTimes(2);
  expect(warn).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: "aborted" }));
});

it("反复查询日志不记录普通请求，拒绝和服务异常各保留一次", () => {
  const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
  const error = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
  const url = "/api/platform/logs/list?page=1";
  for (let i = 0; i < 5; i++) start(url).emit("finish");
  expect(log).not.toHaveBeenCalled();
  start(url, 403).emit("finish");
  start(url, 500).emit("finish");
  expect(log).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ statusCode: 403, outcome: "failed" }),
  );
  expect(error).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ statusCode: 500, exceptional: true }),
  );
});
it.each(["true", "false"])("打印接口成功和失败均不读取正文，脱敏 %s", (redaction) => {
  const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
  const error = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
  const read = vi.fn(() => "内嵌图片测试标记");
  for (const url of [
    "/api/platform/print/templates/update",
    "/api/print/preview",
    "/api/print/templates/detail",
  ]) {
    for (const statusCode of [200, 500]) {
      const reply = Object.assign(new EventEmitter(), { statusCode, writableFinished: true });
      const request = {
        url,
        method: "POST",
        route: { path: url },
        get body() {
          return read();
        },
      };
      requestContext.run("test", () =>
        observeHttp(
          request as never,
          reply as never,
          parseLoggingConfig({ LOG_REDACTION_ENABLED: redaction }, "api"),
        ),
      );
      recordHttpResponse(request, { data: "内嵌图片测试标记" });
      if (statusCode === 500) recordHttpFailure(request, new Error("内嵌图片测试标记"));
      reply.emit("finish");
    }
  }
  expect(read).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledTimes(3);
  expect(error).toHaveBeenCalledTimes(3);
  expect(JSON.stringify([log.mock.calls, error.mock.calls])).not.toContain("内嵌图片测试标记");
});
