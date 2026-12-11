import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { ErrorFile } from "../../common/logging/error-file.js";
import type { SafeEvent } from "../../common/logging/log-event.js";
import { withoutSqlLogging } from "../../common/request-context/request-context.js";
import { ServerConfigService } from "../../config/config.service.js";
import { LogQueue } from "./log-queue.js";
import { LogWriterRepository } from "./log-writer.repository.js";

type FileJob = { exceptional: true; event?: SafeEvent };
@Injectable()
export class LogDelivery implements OnModuleDestroy {
  private database?: LogQueue<SafeEvent>;
  private files?: LogQueue<FileJob>;
  private timer?: NodeJS.Timeout;
  private cleaning = false;
  private dropped = 0;
  private nextWarning = 0;
  constructor(
    private readonly config: ServerConfigService,
    private readonly writer: LogWriterRepository,
  ) {}
  private warn = (count: number) => {
    this.dropped += count;
    if (Date.now() < this.nextWarning) return;
    this.nextWarning = Date.now() + 60000;
    process.stderr.write(
      JSON.stringify({ event: "logging.degraded", dropped: this.dropped }) + "\n",
    );
  };
  start() {
    const policy = this.config.env.logging;
    if (policy.LOG_DATABASE_ENABLED)
      this.database = new LogQueue(
        policy,
        (batch) => withoutSqlLogging(() => this.writer.writeBatch(batch)),
        this.warn,
      );
    if (policy.LOG_FILE_ENABLED) {
      const file = new ErrorFile(
        policy.LOG_FILE_DIR,
        policy.LOG_FILE_RETENTION_DAYS,
        policy.LOG_FILE_MAX_TOTAL_MB,
      );
      this.files = new LogQueue(
        { ...policy, LOG_BATCH_SIZE: 1, LOG_WRITE_RETRY_COUNT: 0 },
        async (jobs) => {
          for (const job of jobs) {
            if (job.event) await file.append(JSON.stringify(job.event));
            else await file.maintain();
          }
        },
        this.warn,
      );
    }
    const clean = () => {
      this.files?.push({ exceptional: true });
      if (!this.database || this.cleaning) return;
      this.cleaning = true;
      void withoutSqlLogging(() => this.writer.removeExpired())
        .catch(() => this.warn(0))
        .finally(() => {
          this.cleaning = false;
        });
    };
    clean();
    this.timer = setInterval(clean, 60000);
    this.timer.unref();
  }
  accept(event: SafeEvent) {
    this.database?.push(event);
    if (event.exceptional) this.files?.push({ exceptional: true, event });
  }
  async onModuleDestroy() {
    clearInterval(this.timer);
    await Promise.all([this.database?.close(), this.files?.close()]);
  }
}
