import { EventEmitter } from "node:events";
import { Logger } from "@nestjs/common";
import { afterEach, expect, it, vi } from "vitest";
import { parseLoggingConfig } from "../../config/logging-config.js";
import { requestContext } from "../request-context/request-context.js";
import { observeHttp, recordStreamOutcome } from "./http-log.js";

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
