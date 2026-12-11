import { expect, it, vi } from "vitest";
import { requestContext } from "../../common/request-context/request-context.js";
import { parseLoggingConfig } from "../../config/logging-config.js";
import { OperationWriter } from "./operation-writer.js";

const config = { env: { logging: parseLoggingConfig({}, "api") } };
const input = {
  action: "rental_cash.receipt_created",
  targetType: "rental_cash_entry",
  result: "succeeded" as const,
};
it("关键写入使用传入事务、保留精确金额和追踪编号，拒绝携带无关字段，写入失败向上抛出", async () => {
  const values = vi.fn().mockRejectedValue(Error("rollback"));
  const writer = new OperationWriter({} as never, config as never);
  const after = { amountMinor: "9007199254740993", currency: "CNY", password: "private" };
  await requestContext.run("req", async (span) => {
    await expect(
      writer.appendRequired({ insert: () => ({ values }) } as never, { ...input, after }),
    ).rejects.toThrow("rollback");
    const row = values.mock.calls[0]?.[0];
    expect(row.traceId).toBe(span.traceId);
    expect(row.changes).toEqual({ after: { amountMinor: after.amountMinor, currency: "CNY" } });
    expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBe(365 * 86400000);
  });
  await writer.onModuleDestroy();
});
it("回滚后的失败使用独立队列，关闭前排空，匿名事件不伪造身份", async () => {
  const onConflictDoNothing = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn(() => ({ onConflictDoNothing }));
  const writer = new OperationWriter({ insert: () => ({ values }) } as never, config as never);
  writer.enqueueOutcome({ ...input, result: "failed" });
  await writer.onModuleDestroy();
  expect(values).toHaveBeenCalledWith([
    expect.objectContaining({ result: "failed", actorUserId: null, changes: {} }),
  ]);
});
it("按分钟分批清理过期平台记录，关闭后停止清理", async () => {
  vi.useFakeTimers();
  try {
    const execute = vi.fn().mockResolvedValue([]);
    const writer = new OperationWriter({ execute } as never, config as never);
    writer.onModuleInit();
    await vi.advanceTimersByTimeAsync(60000);
    expect(execute).toHaveBeenCalledTimes(1);
    await writer.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(60000);
    expect(execute).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
