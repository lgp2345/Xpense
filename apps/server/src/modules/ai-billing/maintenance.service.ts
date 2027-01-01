import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import { createRequestLogger } from "../../common/logging/request-logger.js";
import { MeteringService } from "./metering.service.js";
import { RetentionService } from "./retention.service.js";
@Injectable()
export class MaintenanceService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: ReturnType<typeof setTimeout>;
  private work?: Promise<void>;
  private stopped = false;
  private readonly logger = createRequestLogger("AiMaintenance");
  constructor(
    private readonly meter: MeteringService,
    private readonly retention: RetentionService,
  ) {}
  onApplicationBootstrap() {
    if (process.env.NODE_ENV !== "test") this.start();
  }
  private start() {
    if (this.stopped) return;
    this.work = this.tick()
      .catch(() => this.logger.warn({ event: "ai_maintenance_failed" }))
      .finally(() => {
        if (!this.stopped) this.timer = setTimeout(() => this.start(), 60000).unref();
      });
  }
  async tick() {
    const now = new Date();
    await this.meter.recoverStaleCalls(now);
    await this.retention.purgeDue(now, 200);
  }
  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.work;
  }
}
