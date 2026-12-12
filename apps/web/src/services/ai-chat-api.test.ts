import { expect, it } from "vitest";
import { readChatStream } from "./ai-chat-api";

it("decodes split Chinese characters and requires a terminal event", async () => {
  const bytes = new TextEncoder().encode(
    '{"type":"delta","text":"你"}\n{"type":"end","status":"completed"}\n',
  );
  const events = [];
  for await (const event of readChatStream(
    new ReadableStream({
      start(ctrl) {
        for (const b of bytes) ctrl.enqueue(Uint8Array.of(b));
        ctrl.close();
      },
    }),
  ))
    events.push(event);
  expect(events).toEqual([
    { type: "delta", text: "你" },
    { type: "end", status: "completed" },
  ]);
  await expect(
    (async () => {
      for await (const event of readChatStream(
        new ReadableStream({
          start(c) {
            c.close();
          },
        }),
      ))
        events.push(event);
    })(),
  ).rejects.toThrow("中断");
});

async function decode(events: unknown[]) {
  const bytes = new TextEncoder().encode(
    `${events.map((event) => JSON.stringify(event)).join("\n")}\n`,
  );
  const result = [];
  for await (const event of readChatStream(
    new ReadableStream({
      start(c) {
        for (const byte of bytes) c.enqueue(Uint8Array.of(byte));
        c.close();
      },
    }),
  ))
    result.push(event);
  return result;
}
it("兼容旧流并按消息解析逐字节拆分的中文表格", async () => {
  const messageId = crypto.randomUUID();
  const start = {
    type: "start",
    messageId,
    clientRequestId: crypto.randomUUID(),
    conversationId: crypto.randomUUID(),
  };
  const delta = { type: "delta", text: "查询" };
  const end = { type: "end", status: "completed" };
  const old = [start, delta, end];
  expect(await decode(old)).toEqual(old);
  const block = {
    type: "block",
    messageId,
    block: { type: "table", columns: ["房间"], rows: [["东楼"]] },
  };
  const events = [start, delta, { type: "progress", messageId, text: "查询中" }, block, end];
  expect(await decode(events)).toEqual(events);
  await expect(
    decode([start, { ...block, messageId: crypto.randomUUID() }, end]),
  ).rejects.toThrow();
  await expect(decode([start, { ...block, block: { type: "execute" } }, end])).rejects.toThrow();
});
