import { ChatOpenAI } from "@langchain/openai";
import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ServerConfigService } from "../../config/config.service.js";
export const CHAT_MODEL = Symbol("CHAT_MODEL");
export type ModelMessage = { role: "user" | "assistant"; content: string };
export interface ChatModel {
  ready(): void;
  stream(messages: ModelMessage[], signal: AbortSignal): AsyncIterable<string>;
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
  async *stream(messages: ModelMessage[], signal: AbortSignal) {
    const model = new ChatOpenAI({
      apiKey: this.config.env.OPEN_API_KEY,
      model: this.config.env.OPEN_API_MODEL,
      maxRetries: 0,
      maxTokens: 3000,
      configuration: { baseURL: this.config.env.OPEN_API_BASE_URL },
    });
    for await (const chunk of await model.stream(messages, { signal })) {
      if (chunk.text) yield chunk.text;
    }
  }
}
