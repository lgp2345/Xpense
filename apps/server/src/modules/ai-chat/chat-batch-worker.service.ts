import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import { createRequestLogger } from "../../common/logging/request-logger.js";
import { ChatBatchService } from "./chat-batch.service.js";
import { ChatRetentionService } from "./chat-retention.service.js";
@Injectable()
export class ChatBatchWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: ReturnType<typeof setTimeout>;
  private running?: Promise<void>;
  private stopped = false;
  private readonly logger = createRequestLogger("ChatBatchWorker");
  private nextCleanup = 0;
  constructor(
    private readonly service: ChatBatchService,
    private readonly retention: ChatRetentionService,
  ) {}
  onApplicationBootstrap() {
    if (process.env.NODE_ENV !== "test") this.schedule();
  }
  private schedule() {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.running = this.tick()
        .catch(() => {
          this.logger.warn({ event: "chat_batch_failed" });
        })
        .finally(() => this.schedule());
    }, 3000);
    this.timer.unref();
  }
  async tick() {
    if (Date.now() >= this.nextCleanup) {
      this.nextCleanup = Date.now() + 3600000;
      await this.retention.expireTasks();
    }
    const batch = await this.service.claimBatch();
    if (!batch) return;
    const end = Math.min(batch.items.length, batch.cursor + batch.batchSize);
    for (let i = batch.cursor; i < end && !this.stopped; i++)
      if (!(await this.service.runItem(batch, i))) break;
  }
  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }
}
