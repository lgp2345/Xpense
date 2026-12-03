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
