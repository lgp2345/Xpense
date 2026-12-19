import type {
  ChatConversation,
  ChatEvent,
  ChatHistory,
  ChatSend,
  ChatSpace,
  ChatTaskPreview,
  PageResult,
} from "@xpense/shared";
import { chatBlockSchema } from "@xpense/shared";
import { z } from "zod";
import type { ApiClient } from "./api-client";

const eventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("start"),
    conversationId: z.uuid(),
    clientRequestId: z.uuid(),
    messageId: z.uuid(),
  }),
  z.strictObject({ type: z.literal("block"), messageId: z.uuid(), block: chatBlockSchema }),
  z.strictObject({ type: z.literal("progress"), messageId: z.uuid(), text: z.string() }),
  z.object({ type: z.literal("delta"), text: z.string() }),
  z.object({ type: z.literal("end"), status: z.enum(["completed", "interrupted", "failed"]) }),
]);
export async function* readChatStream(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<ChatEvent> {
  const reader = stream.getReader(),
    decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "";
  let messageId: string | undefined;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let split = buffer.indexOf("\n");
      while (split !== -1) {
        const line = buffer.slice(0, split);
        buffer = buffer.slice(split + 1);
        if (line.trim()) {
          const event = eventSchema.parse(JSON.parse(line));
          if (event.type === "start") {
            if (messageId) throw new Error("重复的消息起始事件");
            messageId = event.messageId;
          }
          if (
            (event.type === "block" || event.type === "progress") &&
            event.messageId !== messageId
          )
            throw new Error("消息标识不匹配");
          yield event;
          if (event.type === "end") return;
        }
        split = buffer.indexOf("\n");
      }
      if (done) throw new Error("连接已中断，请查看历史记录");
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
export function createAiChatApi(client: ApiClient) {
  return {
    tasks: {
      trace: (space: ChatSpace, messageId: string) =>
        client.get<{
          traceId: string | null;
          inputTokens: number | null;
          outputTokens: number | null;
          calls: { kind: string; durationMs: number; failed: boolean }[];
        }>(`/ai-chat/tasks/trace?${new URLSearchParams({ space, messageId })}`),
      removeConversation: (input: { id: string; space: ChatSpace; cancelRemaining: boolean }) =>
        client.post("/ai-chat/tasks/delete-conversation", input, {
          retry: false,
          authRefresh: "ignore",
        }),
      batch: (input: { conversationId: string; items: { id: string; revision: number }[] }) =>
        client.post<{ id: string }>("/ai-chat/tasks/batch", input, {
          retry: false,
          authRefresh: "ignore",
        }),
      batches: () =>
        client.get<
          Array<{
            id: string;
            conversationId: string | null;
            action: string;
            cursor: number;
            failed: number;
            total: number;
            status: "queued" | "completed" | "cancelled" | "paused";
          }>
        >("/ai-chat/tasks/batches"),
      control: (input: { id: string; command: "pause" | "resume" | "cancel" }) =>
        client.post("/ai-chat/tasks/batch-control", input, { retry: false, authRefresh: "ignore" }),
      list: () => client.get<ChatTaskPreview[]>("/ai-chat/tasks/list"),
      confirm: (input: { id: string; revision: number; requestId: string; selected: string[] }) =>
        client.post<{ resultId: string; executionId: string }>("/ai-chat/tasks/confirm", input, {
          retry: false,
          authRefresh: "ignore",
        }),
      update: (input: { id: string; revision: number; values: Record<string, unknown> }) =>
        client.post<ChatTaskPreview>("/ai-chat/tasks/update", input, { retry: false }),
      restore: (id: string) =>
        client.post<ChatTaskPreview>("/ai-chat/tasks/restore", { id }, { retry: false }),
    },
    list: (space: ChatSpace, page: number, signal?: AbortSignal) =>
      client.get<PageResult<ChatConversation>>(
        `/ai-chat/conversations/list?space=${space}&page=${page}`,
        { signal },
      ),
    create: (space: ChatSpace, clientConversationId: string) =>
      client.post<ChatConversation>("/ai-chat/conversations/create", {
        space,
        clientConversationId,
      }),
    history: (
      space: ChatSpace,
      conversationId: string,
      beforeSequence?: number,
      signal?: AbortSignal,
    ) =>
      client.get<ChatHistory>(
        `/ai-chat/messages/list?space=${space}&conversationId=${encodeURIComponent(conversationId)}${beforeSequence ? `&beforeSequence=${beforeSequence}` : ""}`,
        { signal },
      ),
    stop: (space: ChatSpace, conversationId: string, clientRequestId: string) =>
      client.post<{ stopped: boolean }>("/ai-chat/messages/stop", {
        space,
        conversationId,
        clientRequestId,
      }),
    async send(input: ChatSend, signal: AbortSignal, emit: (event: ChatEvent) => void) {
      const { stream, reportFailure } = await client.postStream(
        "/ai-chat/messages/send",
        { ...input, protocolVersion: 2 },
        signal,
      );
      try {
        for await (const event of readChatStream(stream)) {
          if (event.type === "end" && event.status !== "completed") reportFailure();
          emit(event);
        }
      } catch (error) {
        reportFailure();
        throw error;
      }
    },
  };
}
export type AiChatApi = ReturnType<typeof createAiChatApi>;
