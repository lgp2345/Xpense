import { expect, it, vi } from "vitest";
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
