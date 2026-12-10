import { setTimeout as sleep } from "node:timers/promises";
import type { LoggingConfig } from "../../config/logging-config.js";

const maxBytes = 16 * 1024 * 1024;
type Entry<T> = { value: T; bytes: number };

/** 在途批次也占用预算。写入期间只接收新事件，不启动第二个消费者。 */
export class LogQueue<T extends { exceptional: boolean }> {
  private readonly waiting: Entry<T>[] = [];
  private bytes = 0;
  private inFlight = 0;
  private active?: Promise<void>;
  private closed = false;
  private readonly timer: NodeJS.Timeout;
  private readonly stop = new AbortController();
  constructor(
    private readonly policy: LoggingConfig,
    private readonly write: (batch: T[]) => Promise<void>,
    private readonly dropped: (count: number) => void,
  ) {
    this.timer = setInterval(() => this.flush(), policy.LOG_FLUSH_INTERVAL_MS);
    this.timer.unref();
  }
  push(value: T) {
    if (this.closed) return;
    const bytes = Buffer.byteLength(JSON.stringify(value));
    if (bytes > maxBytes) {
      this.dropped(1);
      return;
    }
    while (
      this.waiting.length + this.inFlight >= this.policy.LOG_QUEUE_MAX_SIZE ||
      this.bytes + bytes > maxBytes
    ) {
      const i = value.exceptional ? this.waiting.findIndex((item) => !item.value.exceptional) : -1;
      this.dropped(1);
      if (i < 0) return;
      const removed = this.waiting.splice(i, 1)[0];
      if (removed) this.bytes -= removed.bytes;
    }
    this.waiting.push({ value, bytes });
    this.bytes += bytes;
    if (this.waiting.length >= this.policy.LOG_BATCH_SIZE) this.flush();
  }
  private flush() {
    if (this.active || !this.waiting.length) return;
    this.active = this.consume().finally(() => {
      this.active = undefined;
      if (!this.closed && this.waiting.length >= this.policy.LOG_BATCH_SIZE) this.flush();
    });
  }
  private async consume() {
    while (this.waiting.length && !this.stop.signal.aborted) {
      const batch = this.waiting.splice(0, this.policy.LOG_BATCH_SIZE);
      this.inFlight = batch.length;
      const values = batch.map((item) => item.value);
      for (let attempt = 0; !this.stop.signal.aborted; attempt++) {
        try {
          await this.write(values);
          break;
        } catch {
          if (attempt >= this.policy.LOG_WRITE_RETRY_COUNT) {
            this.dropped(batch.length);
            break;
          }
          await sleep(Math.min(2000, 100 * 2 ** attempt), undefined, {
            signal: this.stop.signal,
          }).catch(() => undefined);
        }
      }
      for (const item of batch) this.bytes -= item.bytes;
      this.inFlight = 0;
    }
  }
  async close() {
    this.closed = true;
    clearInterval(this.timer);
    this.flush();
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.active,
        new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            this.dropped(this.waiting.length + this.inFlight);
            this.stop.abort();
            resolve();
          }, 3000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
}
