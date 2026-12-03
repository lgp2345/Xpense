import { Inject, Injectable } from "@nestjs/common";
import type { ChatEvent, ChatMessage, ChatMessageStatus, ChatSend } from "@xpense/shared";
import { createRequestLogger } from "../../common/logging/request-logger.js";
import { DatabaseTransactionService } from "../../db/database-transaction.service.js";
import { ChatGenerationRepository } from "./chat-generation.repository.js";
import { CHAT_MODEL, type ChatModel, type ModelMessage } from "./chat-model.js";
import type { ChatOwner } from "./chat-space.js";

type Terminal = Exclude<ChatMessageStatus, "generating">;
type ContextRow = Pick<ChatMessage, "role" | "content" | "status">;
/** 按完整问答向前选取历史；32 KiB UTF-8 保守限制输入规模。 */
export function selectChatContext(rows: readonly ContextRow[], question: string): ModelMessage[] {
  const pairs: ModelMessage[][] = [];
  let user: ModelMessage | undefined;
  for (const row of rows) {
    if (row.role === "user") {
      user = { role: "user", content: row.content };
    } else if (user && row.status === "completed") {
      pairs.push([user, { role: "assistant", content: row.content }]);
      user = undefined;
    }
  }
  let remaining = 32768 - Buffer.byteLength(question);
  const selected: ModelMessage[][] = [];
  for (const pair of pairs.reverse()) {
    remaining -= pair.reduce((n, m) => n + Buffer.byteLength(m.content) + 16, 0);
    if (remaining < 0) break;
    selected.unshift(pair);
  }
  return [...selected.flat(), { role: "user", content: question }];
}
export async function generateReply(
  chunks: AsyncIterable<string>,
  signal: AbortSignal,
  delta: (text: string) => void,
  save: (content: string, status: ChatMessageStatus) => Promise<void>,
): Promise<Terminal> {
  let content = "",
    lastWrite = Date.now(),
    status: Terminal = "completed";
  try {
    for await (const text of chunks) {
      if (signal.aborted) break;
      content += text;
      delta(text);
      if (Date.now() - lastWrite >= 700) {
        await save(content, "generating");
        lastWrite = Date.now();
      }
    }
  } catch {
    status = "failed";
  }
  if (signal.aborted) status = "interrupted";
  await save(content, status);
  return status;
}
@Injectable()
export class ChatGenerationService {
  private readonly logger = createRequestLogger("ChatGeneration");
  constructor(
    private readonly transactions: DatabaseTransactionService,
    private readonly repository: ChatGenerationRepository,
    @Inject(CHAT_MODEL) private readonly model: ChatModel,
  ) {}
  async run(
    owner: ChatOwner,
    input: ChatSend,
    disconnected: AbortSignal,
    emit: (event: ChatEvent) => void,
  ) {
    this.model.ready();
    const run = await this.transactions.run((tx) => this.repository.reserve(tx, owner, input));
    const signal = AbortSignal.any([disconnected, AbortSignal.timeout(120000)]);
    emit({
      type: "start",
      conversationId: input.conversationId,
      clientRequestId: input.clientRequestId,
      messageId: run.message.id,
    });
    if (run.kind === "replay") {
      emit({ type: "delta", text: run.message.content });
      emit({ type: "end", status: run.status });
      return;
    }
    const context = selectChatContext(run.history, run.question);
    const status = await generateReply(
      this.model.stream(context, signal),
      signal,
      (text) => emit({ type: "delta", text }),
      (content, state) => this.repository.save(run.message.id, content, state),
    );
    if (status === "failed")
      this.logger.warn({
        event: "chat_generation_failed",
        conversationId: input.conversationId,
        messageId: run.message.id,
      });
    emit({ type: "end", status });
  }
}
