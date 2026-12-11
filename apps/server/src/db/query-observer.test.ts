import { tracingChannel } from "node:diagnostics_channel";
import { expect, it } from "vitest";
import type { SafeEvent } from "../common/logging/log-event.js";
import { requestContext } from "../common/request-context/request-context.js";
import { parseLoggingConfig } from "../config/logging-config.js";
import { observeQueries } from "./query-observer.js";

it("仅超过阈值才算慢，失败和取消单独记录，停止订阅后不再采集", () => {
  const events: SafeEvent[] = [];
  const stop = observeQueries(parseLoggingConfig({}, "api"), (e) => events.push(e));
  const channel = tracingChannel("postgres:query");
  function send(duration: number, error?: unknown) {
    const context = { queued: 10, complete: 10 + duration, query: "select $1, 'private'", error };
    channel.start.publish(context);
    channel.asyncEnd.publish(context);
  }
  try {
    requestContext.run("test", () => {
      for (const ms of [499, 500, 501]) send(ms);
      send(1, Error("private"));
      send(2, { code: "57014" });
    });
  } finally {
    stop();
  }
  requestContext.run("test", () => send(600));
  expect(events.map((e) => [e.durationMs, e.slow, e.outcome])).toEqual([
    [501, true, "completed"],
    [1, false, "failed"],
    [2, false, "aborted"],
  ]);
  expect(JSON.stringify(events)).not.toContain("private");
});
