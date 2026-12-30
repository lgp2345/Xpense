import { ChatOpenAI } from "@langchain/openai";
import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { z } from "zod";
import { observeModel, observeOutbound } from "../../common/logging/outbound-call.js";
import { ServerConfigService } from "../../config/config.service.js";
import { streamChatModelWithTools } from "./chat-model-tools.js";

import { type ModelMeter, observeUsageResponse } from "./model-usage.js";
export const CHAT_MODEL = Symbol("CHAT_MODEL");
export type ModelMessage = { role: "user" | "assistant"; content: string };
export type ChatModelTool = {
  name: string;
  description: string;
  inputSchema: z.ZodType;
};
export type ChatModelToolOptions = {
  meter?: ModelMeter;
  systemGuidance: string;
  /** 每次模型调用前重新校验权限，并返回该轮最新可用工具。 */
  authorizeModelCall(round: number, signal: AbortSignal): Promise<readonly ChatModelTool[]>;
  parallelReads?: boolean;
  executeTool(
    name: string,
    input: unknown,
    callId: string,
    signal: AbortSignal,
    effects?: Array<() => Promise<void>>,
  ): Promise<unknown>;
};
export interface ChatModel {
  ready(): void;
  stream(messages: ModelMessage[], signal: AbortSignal, meter?: ModelMeter): AsyncIterable<string>;
  streamWithTools(
    messages: ModelMessage[],
    options: ChatModelToolOptions,
    signal: AbortSignal,
  ): AsyncIterable<string>;
}
@Injectable()
export class OpenAiChatModel implements ChatModel {
  constructor(private readonly config: ServerConfigService) {}
  ready() {
    const { OPEN_API_KEY, OPEN_API_BASE_URL, OPEN_API_MODEL } = this.config.env;
    if (!OPEN_API_KEY || !OPEN_API_BASE_URL || !OPEN_API_MODEL) {
      throw new ServiceUnavailableException("聊天服务尚未配置");
    }
  }
  async *stream(messages: ModelMessage[], signal: AbortSignal, meter?: ModelMeter) {
    const model = this.createModel(meter);
    for await (const chunk of observeModel(
      this.config.env.logging,
      this.config.env.OPEN_API_MODEL,
      signal,
      () => model.stream(messages, { signal }),
      messages.map((message) => message.content),
    )) {
      if (chunk.text) yield chunk.text;
    }
  }

  streamWithTools(
    messages: ModelMessage[],
    options: ChatModelToolOptions,
    signal: AbortSignal,
  ): AsyncIterable<string> {
    return streamChatModelWithTools(
      this.createModel(options.meter),
      messages,
      options,
      signal,
      this.config.env.logging,
      this.config.env.OPEN_API_MODEL,
    );
  }

  private createModel(meter?: ModelMeter) {
    let nextRound = 0;
    return new ChatOpenAI({
      apiKey: this.config.env.OPEN_API_KEY,
      model: this.config.env.OPEN_API_MODEL,
      maxRetries: 0,
      maxTokens: 3000,
      modelKwargs: { thinking: { type: "disabled" } },
      configuration: {
        baseURL: this.config.env.OPEN_API_BASE_URL,
        fetch: (input, init) =>
          observeOutbound(
            this.config.env.logging,
            init?.signal ?? undefined,
            async () => {
              if (!meter) return fetch(input, init);
              const round = nextRound++;
              const { OPEN_API_MODEL, OPEN_API_BASE_URL } = this.config.env;
              init?.signal?.throwIfAborted();
              await meter.begin?.(
                round,
                OPEN_API_MODEL ?? "",
                new URL(OPEN_API_BASE_URL ?? "https://api.openai.com").hostname,
              );
              const response = await fetch(input, init);
              return observeUsageResponse(response, (e) => meter.usage(round, e));
            },
            init?.body,
          ),
      },
    });
  }
}
