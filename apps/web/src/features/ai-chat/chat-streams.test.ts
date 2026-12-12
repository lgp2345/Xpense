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
it("四个会话独立并发，同一会话不排队，停止确认前保持连接", async () => {
  const streams = createChatStreams(),
    finish = Promise.withResolvers<void>(),
    ack = Promise.withResolvers<void>();
  const send = vi.fn(async () => finish.promise);
  const runs = ["a", "b", "c", "d"].map((id) => streams.start(id, "问题", send, vi.fn(), id));
  await streams.start("a", "重复", send, vi.fn());
  expect(send).toHaveBeenCalledTimes(4);
  const stop = vi.fn(() => ack.promise);
  const pending = streams.stop("a", stop);
  expect(stop).toHaveBeenCalledWith("a");
  expect(streams.store.getState().a?.running).toBe(true);
  ack.resolve();
  await pending;
  finish.resolve();
  await Promise.all(runs);
  expect(streams.store.getState().a?.status).toBe("interrupted");
  expect(streams.store.getState().b?.status).not.toBe("interrupted");
});

it("意外断线不保留助手半截正文", async () => {
  const streams = createChatStreams();
  await streams.start(
    "a",
    "原问题",
    async (_, emit) => {
      emit({ type: "start", messageId: "m", conversationId: "a", clientRequestId: "c" });
      emit({ type: "delta", text: "半截" });
      throw new Error("断线");
    },
    vi.fn(),
  );
  expect(streams.store.getState().a).toMatchObject({
    question: "原问题",
    content: "",
    status: "failed",
  });
});
