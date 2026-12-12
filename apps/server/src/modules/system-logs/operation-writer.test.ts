import { expect, it, vi } from "vitest";
import { requestContext } from "../../common/request-context/request-context.js";
import { parseLoggingConfig } from "../../config/logging-config.js";
import { AuditService } from "../audit/audit.service.js";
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

it("关闭脱敏只保留实际变更，跳过嵌套敏感字段，保留大额整数", async () => {
  const values = vi.fn();
  const logging = parseLoggingConfig({ LOG_REDACTION_ENABLED: "false" }, "api");
  const writer = new OperationWriter({} as never, { env: { logging } } as never);
  await writer.appendRequired({ insert: () => ({ values }) } as never, {
    ...input,
    before: { name: "甲", currency: "CNY" },
    after: {
      name: "乙",
      currency: "CNY",
      amountMinor: "9007199254740993",
      contact: { token: "sentinel", room: "301" },
    },
  });
  expect(values.mock.calls[0]?.[0].changes).toEqual({
    before: { name: "甲" },
    after: { name: "乙", amountMinor: "9007199254740993", contact: { room: "301" } },
  });
});

it("角色和菜单已有的审计变更进入详细操作日志，默认仍执行白名单", async () => {
  const samples = [
    {
      action: "role.updated",
      metadata: { nameFrom: "甲", nameTo: "乙", descriptionFrom: "旧", descriptionTo: "旧" },
    },
    {
      action: "menu.updated",
      metadata: {
        name: { before: "甲", after: "乙" },
        password: { before: "sentinel", after: "sentinel2" },
      },
    },
  ];
  for (const LOG_REDACTION_ENABLED of ["false", "true"]) {
    const logging = parseLoggingConfig({ LOG_REDACTION_ENABLED }, "api");
    const writer = new OperationWriter({} as never, { env: { logging } } as never);
    const audit = new AuditService({ append: vi.fn() } as never, undefined, writer);
    for (const sample of samples) {
      const values = vi.fn();
      await audit.appendRequired({ ...input, ...sample }, { insert: () => ({ values }) } as never);
      expect(values.mock.calls[0]?.[0].changes).toEqual(
        LOG_REDACTION_ENABLED === "true" ? {} : { before: { name: "甲" }, after: { name: "乙" } },
      );
    }
  }
});
