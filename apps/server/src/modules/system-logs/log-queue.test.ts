import { afterEach, expect, it, vi } from "vitest";
import { parseLoggingConfig } from "../../config/logging-config.js";
import { LogQueue } from "./log-queue.js";

const policy = parseLoggingConfig({}, "api");
const item = { exceptional: false };
afterEach(() => vi.useRealTimers());
it("满批或超时写入，单消费者，关闭排空", async () => {
  vi.useFakeTimers();
  const write = vi.fn(async () => {});
  const queue = new LogQueue(policy, write, vi.fn());
  for (let i = 0; i < 99; i++) queue.push(item);
  expect(write).not.toHaveBeenCalled();
  queue.push(item);
  expect(write).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  queue.push(item);
  await vi.advanceTimersByTimeAsync(1000);
  expect(write).toHaveBeenCalledTimes(2);
  queue.push(item);
  await queue.close();
  expect(write).toHaveBeenCalledTimes(3);
});
it("拥堵优先保留异常，重试复用记录并聚合告警", async () => {
  const write = vi.fn().mockRejectedValueOnce(Error()).mockResolvedValue(undefined);
  const warn = vi.fn();
  const queue = new LogQueue({ ...policy, LOG_BATCH_SIZE: 1, LOG_QUEUE_MAX_SIZE: 2 }, write, warn);
  queue.push(item);
  queue.push(item);
  queue.push({ exceptional: true });
  await queue.close();
  expect(write.mock.calls[0]).toEqual(write.mock.calls[1]);
  expect(write.mock.calls[2]?.[0]).toEqual([{ exceptional: true }]);
  expect(warn).toHaveBeenCalled();
});
it("挂起写入最多等待三秒，关闭后拒绝接收", async () => {
  vi.useFakeTimers();
  const warn = vi.fn(),
    write = vi.fn(() => new Promise<void>(() => {}));
  const queue = new LogQueue(policy, write, warn);
  queue.push(item);
  const done = queue.close();
  await vi.advanceTimersByTimeAsync(3000);
  await done;
  queue.push(item);
  expect(warn).toHaveBeenCalledWith(1);
  expect(write).toHaveBeenCalledOnce();
});
it("数据库不可用且重试耗尽时统计丢弃", async () => {
  const warn = vi.fn(),
    write = vi.fn().mockRejectedValue(Error());
  const queue = new LogQueue({ ...policy, LOG_WRITE_RETRY_COUNT: 1 }, write, warn);
  queue.push(item);
  await queue.close();
  expect(write).toHaveBeenCalledTimes(2);
  expect(warn).toHaveBeenCalledWith(1);
});
