import { expect, it, vi } from "vitest";
import { generateReply, selectChatContext } from "./chat-generation.service.js";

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
it("uses complete turns with the latest retry and the current question once", () => {
  const history = [
    { role: "user", content: "旧", status: "completed" },
    { role: "assistant", content: "片段", status: "failed" },
    { role: "assistant", content: "完成", status: "completed" },
  ] as const;
  expect(selectChatContext(history, "新")).toEqual([
    { role: "user", content: "旧" },
    { role: "assistant", content: "完成" },
    { role: "user", content: "新" },
  ]);
});
