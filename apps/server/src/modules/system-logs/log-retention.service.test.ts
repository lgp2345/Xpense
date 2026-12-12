import { expect, it, vi } from "vitest";
import { createConsoleLogger } from "../../common/logging/console-format.js";
import { ErrorFile } from "../../common/logging/error-file.js";
import { sanitizeEvent } from "../../common/logging/sanitize-event.js";
import { parseLoggingConfig } from "../../config/logging-config.js";
import { LogDelivery } from "./log-delivery.js";

it("仅初始化生产入口启用的输出，关闭时排空并停止清理", async () => {
  vi.useFakeTimers();
  try {
    const logging = parseLoggingConfig({ LOG_FILE_ENABLED: "false" }, "api");
    const writer = { removeExpired: vi.fn(async () => {}), writeBatch: vi.fn(async () => {}) };
    const delivery = new LogDelivery({ env: { logging } } as never, writer as never);
    delivery.start();
    delivery.accept(
      sanitizeEvent(
        {
          kind: "task",
          requestId: null,
          traceId: "t",
          spanId: "s",
          parentSpanId: null,
          startedAt: 0,
          durationMs: 1,
          exceptional: false,
          slow: false,
          outcome: "completed",
        },
        logging,
      ),
    );
    await delivery.onModuleDestroy();
    expect(writer.writeBatch).toHaveBeenCalledOnce();
    expect(writer.removeExpired).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it("关闭业务脱敏时，控制台、数据库队列与异常文件收到同一份已过滤正文", async () => {
  const logging = parseLoggingConfig(
    {
      NODE_ENV: "development",
      LOG_REDACTION_ENABLED: "false",
      LOG_CONSOLE_MODE: "json",
    },
    "api",
  );
  const writer = { removeExpired: vi.fn(async () => {}), writeBatch: vi.fn(async () => {}) };
  const files: string[] = [];
  const append = vi.spyOn(ErrorFile.prototype, "append").mockImplementation(async (line) => {
    files.push(line);
  });
  const maintain = vi.spyOn(ErrorFile.prototype, "maintain").mockResolvedValue(undefined);
  const delivery = new LogDelivery({ env: { logging } } as never, writer as never);
  const lines: string[] = [];
  const logger = createConsoleLogger(
    logging,
    (line) => lines.push(line),
    (event) => delivery.accept(event),
  );
  const request = { body: { room: "A101", password: "sentinel" } };
  try {
    delivery.start();
    logger.error(
      sanitizeEvent(
        {
          kind: "request",
          route: "/api/contracts/update",
          requestId: null,
          traceId: "t",
          spanId: "s",
          parentSpanId: null,
          startedAt: 0,
          durationMs: 1,
          exceptional: true,
          slow: false,
          outcome: "failed",
          request,
          response: { items: [{ token: "sentinel", status: "draft" }] },
          error: new Error("sentinel"),
        },
        logging,
      ),
    );
    request.body.room = "sentinel";
  } finally {
    await delivery.onModuleDestroy();
    append.mockRestore();
    maintain.mockRestore();
  }
  for (const target of [lines, writer.writeBatch.mock.calls, files]) {
    const output = JSON.stringify(target);
    expect(output).toContain("A101");
    expect(output).toContain("draft");
    expect(output).not.toContain("sentinel");
  }
});
