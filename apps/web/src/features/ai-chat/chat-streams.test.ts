import { expect, it, vi } from "vitest";
import { createChatStreams } from "./chat-streams";

it("keeps simultaneous replies separate and discards callbacks after logout", async () => {
  const streams = createChatStreams();
  let release = () => {};
  const pending = new Promise<void>((r) => {
    release = r;
  });
  const tasks = ["a", "b"].map((id) =>
    streams.start(
      id,
      "问题",
      async (signal, emit) => {
        emit({ type: "delta", text: id });
        await pending;
        if (!signal.aborted) emit({ type: "delta", text: "迟到" });
      },
      vi.fn(),
    ),
  );
  expect(streams.store.getState().a?.content).toBe("a");
  expect(streams.store.getState().b?.content).toBe("b");
  streams.stop("a");
  expect(streams.store.getState().b?.running).toBe(true);
  streams.clear();
  release();
  await Promise.all(tasks);
  expect(streams.store.getState()).toEqual({});
});

it("accepts a new turn while the previous terminal response is refreshing history", async () => {
  const streams = createChatStreams();
  const refetch = Promise.withResolvers<void>();
  const first = streams.start(
    "a",
    "第一轮",
    async (_signal, emit) => {
      emit({ type: "end", status: "completed" });
    },
    () => refetch.promise,
  );
  await Promise.resolve();
  const send = vi.fn().mockResolvedValue(undefined);
  await streams.start("a", "第二轮", send, vi.fn());
  refetch.resolve();
  await first;
  expect(send).toHaveBeenCalledOnce();
});
