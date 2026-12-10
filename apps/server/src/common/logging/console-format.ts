import type { LoggerService } from "@nestjs/common";
import { pino } from "pino";
import type { LoggingConfig } from "../../config/logging-config.js";
import { requestContext } from "../request-context/request-context.js";
import type { SafeEvent } from "./log-event.js";
import { isSafeEvent } from "./sanitize-event.js";

export function createConsoleLogger(
  policy: LoggingConfig,
  write: (line: string) => void = (line) => {
    process.stdout.write(line);
  },
  deliver?: (event: SafeEvent) => void,
): LoggerService {
  const mode = policy.LOG_CONSOLE_MODE;
  const logger = pino(
    { level: policy.LOG_LEVEL, redact: ["password", "token", "authorization", "cookie"] },
    {
      write(line: string) {
        if (mode === "json") {
          write(line);
          return;
        }
        const entry = JSON.parse(line);
        const block =
          mode === "block" ||
          (mode === "mixed" && (entry.exceptional || entry.kind === "http" || entry.kind === "ai"));
        write((entry.slow ? "[慢] " : "") + JSON.stringify(entry, null, block ? 2 : 0) + "\n");
      },
    },
  );
  function send(level: "info" | "warn" | "error" | "debug" | "trace" | "fatal") {
    return (value: unknown) => {
      if (isSafeEvent(value)) {
        deliver?.(value);
        logger[level](value);
        return;
      }
      const name =
        value && typeof value === "object"
          ? Object.getOwnPropertyDescriptor(value, "event")?.value
          : undefined;
      const event =
        typeof name === "string" && /^[a-z][a-z._]{0,63}$/.test(name) ? name : "application";
      logger[level]({ ...requestContext.currentSpan(), event });
    };
  }
  return {
    log: send("info"),
    warn: send("warn"),
    error: send("error"),
    debug: send("debug"),
    verbose: send("trace"),
    fatal: send("fatal"),
  };
}
