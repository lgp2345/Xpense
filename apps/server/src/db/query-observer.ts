import { tracingChannel } from "node:diagnostics_channel";
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import type { SafeEvent, SpanContext } from "../common/logging/log-event.js";
import { sanitizeEvent } from "../common/logging/sanitize-event.js";
import {
  requestContext,
  sqlLoggingSuppressed,
  withoutSqlLogging,
} from "../common/request-context/request-context.js";
import { ServerConfigService } from "../config/config.service.js";
import type { LoggingConfig } from "../config/logging-config.js";

type QueryTrace = {
  query: string | null;
  queued: number;
  complete: number;
  error?: { code?: string };
};

// 驱动在入队和最终结算时发布同一对象。只保存起始上下文，不读取结果集。
export function observeQueries(policy: LoggingConfig, emit: (event: SafeEvent) => void) {
  const channel = tracingChannel("postgres:query");
  const pending = new WeakMap<object, { span: SpanContext; startedAt: number }>();
  const handlers = {
    start(value: unknown) {
      if (!requestContext.currentSpan() || sqlLoggingSuppressed()) return;
      requestContext.withChildSpan("sql", (span) =>
        pending.set(value as object, { span, startedAt: Date.now() }),
      );
    },
    asyncEnd(value: unknown) {
      const query = value as QueryTrace;
      const entry = pending.get(query);
      if (!entry) return;
      pending.delete(query);
      const durationMs = query.complete - query.queued;
      const slow = durationMs > policy.LOG_SQL_SLOW_MS;
      if (!slow && !query.error && !policy.LOG_SQL_ALL) return;
      const outcome =
        query.error?.code === "57014" ? "aborted" : query.error ? "failed" : "completed";
      try {
        const event = sanitizeEvent(
          {
            ...entry.span,
            startedAt: entry.startedAt,
            durationMs,
            slow,
            outcome,
            exceptional: Boolean(query.error),
            service: "PostgreSQL",
            request: query.query,
            error: query.error,
          },
          policy,
        );
        withoutSqlLogging(() => emit(event));
      } catch {
        // diagnostics_channel 的回调异常会影响宿主进程，降级信息不包含驱动数据。
        process.stderr.write('{"event":"logging.degraded","source":"sql"}\n');
      }
    },
  };
  channel.subscribe(handlers);
  return () => channel.unsubscribe(handlers);
}

@Injectable()
export class QueryObserver implements OnModuleInit, OnModuleDestroy {
  private stop?: () => void;
  constructor(private readonly config: ServerConfigService) {}
  onModuleInit() {
    const policy = this.config.env.logging;
    if (!policy?.LOG_SQL_ENABLED) return;
    const logger = new Logger(QueryObserver.name);
    this.stop = observeQueries(policy, (event) => {
      if (event.exceptional) logger.error(event);
      else if (event.slow) logger.warn(event);
      else logger.log(event);
    });
  }
  onModuleDestroy() {
    this.stop?.();
  }
}
