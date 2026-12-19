import { expect, it } from "vitest";
import { cleanupDates, deleteDecision } from "./chat-retention.service.js";

it("仅作废未确认任务，已授权队列按选择保留", () => {
  expect(deleteDecision("pending", false)).toBe("cancel");
  expect(deleteDecision("queued", false)).toBe("keep");
  expect(deleteDecision("queued", true)).toBe("cancel");
  expect(deleteDecision("completed", true)).toBe("keep");
});
it("7天清草稿，90天清终态", () => {
  const now = new Date("2026-12-13T08:00:00Z");
  const dates = cleanupDates(now);
  expect(now.getTime() - dates.draft.getTime()).toBe(7 * 86400000);
  expect(now.getTime() - dates.terminal.getTime()).toBe(90 * 86400000);
});
