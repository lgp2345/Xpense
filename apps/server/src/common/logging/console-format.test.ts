import { expect, it } from "vitest";
import { parseLoggingConfig } from "../../config/logging-config.js";
import { createConsoleLogger } from "./console-format.js";
import { sanitizeEvent } from "./sanitize-event.js";

it.each(["single", "mixed", "block", "json"])("终端模式 %s 仅输出清洗后的内容", (mode) => {
  const policy = parseLoggingConfig({ LOG_CONSOLE_MODE: mode }, "api");
  const lines: string[] = [];
  const logger = createConsoleLogger(policy, (line) => lines.push(line));
  const event = {
    kind: "request" as const,
    requestId: "r",
    traceId: "t",
    spanId: "s",
    parentSpanId: null,
    startedAt: 0,
    durationMs: 2,
    outcome: "completed" as const,
    exceptional: false,
    slow: false,
  };
  logger.log(sanitizeEvent(event, policy));
  logger.error(
    sanitizeEvent({ ...event, exceptional: true, error: new Error("sentinel\nforged") }, policy),
  );
  logger.error({ password: "sentinel" });
  expect(lines).toHaveLength(3);
  expect(lines.join("")).not.toContain("sentinel");
  expect(lines[0]).toContain("t");
  if (mode === "json") expect(JSON.parse(lines[0] ?? "")).toMatchObject({ traceId: "t" });
  expect(lines[0]?.trim().includes("\n")).toBe(mode === "block");
  expect(lines[1]?.trim().includes("\n")).toBe(mode === "block" || mode === "mixed");
});
