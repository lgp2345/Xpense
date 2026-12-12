import { z } from "zod";

export class LoggingConfigError extends Error {}
const flag = (fallback: boolean) =>
  z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .default(fallback);
const count = (fallback: number, min: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.int().min(min).max(2147483647))
    .default(fallback);
const list = z.string().transform((value) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean),
);

/** 仅显式开发环境允许默认采集正文，摘要模式优先于各方向开关。 */
export function parseLoggingConfig(env: NodeJS.ProcessEnv, prefix: string) {
  const development = env.NODE_ENV === "development";
  const result = z
    .object({
      LOG_LEVEL: z
        .enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"])
        .default("info"),
      LOG_CONSOLE_MODE: z
        .enum(["single", "block", "mixed", "json"])
        .default(development ? "mixed" : "json"),
      LOG_PAYLOAD_MODE: z.enum(["detail", "summary"]).default(development ? "detail" : "summary"),
      LOG_REDACTION_ENABLED: flag(true),
      LOG_REQUEST_BODY_ENABLED: flag(development),
      LOG_RESPONSE_BODY_ENABLED: flag(development),
      LOG_AI_CONTENT_ENABLED: flag(development),
      LOG_DATABASE_ENABLED: flag(true),
      LOG_FILE_ENABLED: flag(true),
      LOG_FILE_DIR: z.string().trim().min(1).default("logs"),
      LOG_EXCLUDE_PATHS: list.default(["/health", `/${prefix}/platform/logs/**`]),
      LOG_EXCLUDE_METHODS: list.default(["OPTIONS"]),
      LOG_RETENTION_DAYS: count(7, 1),
      LOG_ERROR_RETENTION_DAYS: count(30, 1),
      LOG_OPERATION_RETENTION_DAYS: count(365, 1),
      LOG_FILE_MAX_TOTAL_MB: count(500, 1),
      LOG_FILE_RETENTION_DAYS: count(30, 1),
      LOG_BATCH_SIZE: count(100, 1),
      LOG_FLUSH_INTERVAL_MS: count(1000, 1),
      LOG_QUEUE_MAX_SIZE: count(5000, 1),
      LOG_WRITE_RETRY_COUNT: count(3, 0),
      LOG_SLOW_REQUEST_MS: count(1000, 1),
      LOG_SLOW_HTTP_MS: count(3000, 1),
      LOG_SLOW_AI_FIRST_TOKEN_MS: count(5000, 1),
      LOG_SLOW_AI_TOTAL_MS: count(60000, 1),
      LOG_SQL_ENABLED: flag(true),
      LOG_SQL_ALL: flag(false),
      LOG_SQL_SLOW_MS: count(500, 1),
      LOG_SQL_PARAMS: flag(false),
      LOG_REQUEST_MAX_KB: count(16, 1),
      LOG_RESPONSE_MAX_KB: count(32, 1),
      LOG_HTTP_MAX_KB: count(32, 1),
      LOG_AI_MAX_KB: count(64, 1),
      LOG_SQL_MAX_KB: count(8, 1),
      LOG_STACK_MAX_KB: count(32, 1),
    })
    .safeParse(env);
  if (!result.success)
    throw new LoggingConfigError(
      "日志配置无效 " + result.error.issues.map((issue) => issue.path.join(".")).join(", "),
    );
  const config = result.data;
  if (config.LOG_BATCH_SIZE > config.LOG_QUEUE_MAX_SIZE)
    throw new LoggingConfigError("LOG_BATCH_SIZE 不能超过 LOG_QUEUE_MAX_SIZE");
  if (config.LOG_PAYLOAD_MODE === "summary") {
    config.LOG_REQUEST_BODY_ENABLED = false;
    config.LOG_RESPONSE_BODY_ENABLED = false;
    config.LOG_AI_CONTENT_ENABLED = false;
    config.LOG_SQL_PARAMS = false;
  }
  return config;
}
export type LoggingConfig = ReturnType<typeof parseLoggingConfig>;
