import { expect, it, vi } from "vitest";
import { generateReply } from "./chat-generation.service.js";

it("keeps partial text and records an interrupted reply", async () => {
  const controller = new AbortController();
  async function* model() {
    yield "你好";
    controller.abort();
    yield "late";
  }
  const save = vi.fn(),
    emit = vi.fn();
  await generateReply(model(), controller.signal, emit, save);
  expect(save).toHaveBeenLastCalledWith("你好", "interrupted");
  expect(emit).toHaveBeenCalledOnce();
});
it("records an upstream failure after a partial reply", async () => {
  async function* model() {
    yield "一";
    throw new Error("upstream");
  }
  const save = vi.fn();
  expect(await generateReply(model(), new AbortController().signal, vi.fn(), save)).toBe("failed");
  expect(save).toHaveBeenLastCalledWith("一", "failed");
});
