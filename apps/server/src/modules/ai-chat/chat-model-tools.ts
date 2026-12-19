import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from "@langchain/core/messages";
import { tool } from "@langchain/core/tools";
import type { ChatOpenAI } from "@langchain/openai";
import { BadGatewayException } from "@nestjs/common";
import { observeModel, observeTool } from "../../common/logging/outbound-call.js";
import type { LoggingConfig } from "../../config/logging-config.js";
import type { ChatModelTool, ChatModelToolOptions, ModelMessage } from "./chat-model.js";
import { runReadGroup } from "./chat-step-runner.service.js";
import { independentReads } from "./chat-task-plan.js";

const MAX_TOOL_EXECUTIONS = 12;
const TOOL_LIMIT_MESSAGE =
  "本轮已达到十二次工具查询上限，未执行此调用。请基于已取得的信息回答，并说明已查范围。";

type PendingToolCall = {
  index: number;
  id: string;
  name: string;
  args: string;
};

type ValidToolCall = PendingToolCall & { input: Record<string, unknown> };

/** 执行有界的模型工具往返；工具结果只作为服务端消息回传给模型。 */
export async function* streamChatModelWithTools(
  model: ChatOpenAI,
  messages: ModelMessage[],
  options: ChatModelToolOptions,
  signal: AbortSignal,
  policy: LoggingConfig,
  modelName: string | undefined,
): AsyncGenerator<string> {
  const conversation: BaseMessage[] = [
    new SystemMessage(options.systemGuidance),
    ...messages.map((message) =>
      message.role === "user" ? new HumanMessage(message.content) : new AIMessage(message.content),
    ),
  ];
  const seenCallIds = new Set<string>();
  let executedToolCount = 0;
  let round = 0;

  while (true) {
    signal.throwIfAborted();
    const tools = await options.authorizeModelCall(round, signal);
    signal.throwIfAborted();
    const toolsByName = validateToolList(tools);
    const mayExecuteTools = executedToolCount < MAX_TOOL_EXECUTIONS;
    const roundModel =
      mayExecuteTools && tools.length > 0 ? model.bindTools(tools.map(toLangChainTool)) : model;
    const textParts: string[] = [];
    const fragments = new Map<number, PendingToolCall>();

    for await (const chunk of observeModel(
      policy,
      modelName,
      signal,
      () => roundModel.stream(conversation, { signal }),
      messages.map((message) => message.content),
    )) {
      if (chunk.text) {
        textParts.push(chunk.text);
        yield chunk.text;
      }
      for (const fragment of chunk.tool_call_chunks ?? []) {
        appendToolCallFragment(fragments, fragment);
      }
    }

    const calls = [...fragments.values()].sort((left, right) => left.index - right.index);
    if (calls.length === 0) return;
    if (!mayExecuteTools) throw invalidToolCall();

    const validCalls = validateToolCalls(calls, toolsByName, seenCallIds);
    for (const call of validCalls) seenCallIds.add(call.id);
    conversation.push(
      new AIMessage({
        content: textParts.join(""),
        tool_calls: validCalls.map(({ id, name, input }) => ({
          type: "tool_call",
          id,
          name,
          args: input,
        })),
      }),
    );

    for (let i = 0; i < validCalls.length; i++) {
      const call = validCalls[i];
      if (!call) throw invalidToolCall();
      signal.throwIfAborted();
      if (executedToolCount >= MAX_TOOL_EXECUTIONS) {
        conversation.push(
          new ToolMessage({
            content: JSON.stringify({ message: TOOL_LIMIT_MESSAGE }),
            tool_call_id: call.id,
            name: call.name,
          }),
        );
        continue;
      }

      if (options.parallelReads && independentReads.has(call.name)) {
        const group = [call];
        while (group.length + executedToolCount < MAX_TOOL_EXECUTIONS) {
          const next = validCalls[i + 1];
          if (!next || !independentReads.has(next.name)) break;
          group.push(next);
          i++;
        }
        if (group.length > 1) {
          const results = await runReadGroup(group, signal, (item, effects) =>
            observeTool(
              item.name,
              policy,
              signal,
              () => options.executeTool(item.name, item.input, item.id, signal, effects),
              item.input,
            ),
          );
          executedToolCount += group.length;
          for (const [index, item] of group.entries())
            conversation.push(
              new ToolMessage({
                content: serializeToolResult(results[index]),
                tool_call_id: item.id,
                name: item.name,
              }),
            );
          continue;
        }
      }
      const result = await observeTool(
        call.name,
        policy,
        signal,
        () => options.executeTool(call.name, call.input, call.id, signal),
        call.input,
      );
      executedToolCount += 1;
      conversation.push(
        new ToolMessage({
          content: serializeToolResult(result),
          tool_call_id: call.id,
          name: call.name,
        }),
      );
    }

    if (executedToolCount >= MAX_TOOL_EXECUTIONS) {
      conversation.push(new SystemMessage(TOOL_LIMIT_MESSAGE));
    }
    round += 1;
  }
}

function validateToolList(tools: readonly ChatModelTool[]): Map<string, ChatModelTool> {
  const toolsByName = new Map<string, ChatModelTool>();
  for (const definition of tools) {
    if (
      !definition.name ||
      !definition.description ||
      typeof definition.inputSchema?.parse !== "function" ||
      toolsByName.has(definition.name)
    ) {
      throw new BadGatewayException("聊天服务返回了无效的工具定义");
    }
    toolsByName.set(definition.name, definition);
  }
  return toolsByName;
}

function toLangChainTool(definition: ChatModelTool) {
  return tool(
    async () => {
      throw new Error("模型工具必须通过服务端执行回调处理");
    },
    {
      name: definition.name,
      description: definition.description,
      // 按输入声明参数，避免把后端补齐的默认值（如分页）标成模型必填项。
      schema: definition.inputSchema.toJSONSchema({ io: "input" }),
    },
  );
}

function appendToolCallFragment(
  fragments: Map<number, PendingToolCall>,
  fragment: { index?: number | string; id?: string; name?: string; args?: string },
) {
  const index = Number(fragment.index);
  if (!Number.isSafeInteger(index) || index < 0) throw invalidToolCall();

  const current = fragments.get(index) ?? { index, id: "", name: "", args: "" };
  current.id += fragment.id ?? "";
  current.name += fragment.name ?? "";
  current.args += fragment.args ?? "";
  fragments.set(index, current);
}

function validateToolCalls(
  calls: PendingToolCall[],
  toolsByName: Map<string, ChatModelTool>,
  seenCallIds: Set<string>,
): ValidToolCall[] {
  const idsInRound = new Set<string>();
  return calls.map((call) => {
    if (
      !call.id ||
      !call.name ||
      idsInRound.has(call.id) ||
      seenCallIds.has(call.id) ||
      !toolsByName.has(call.name)
    ) {
      throw invalidToolCall();
    }
    idsInRound.add(call.id);

    let input: unknown;
    try {
      input = JSON.parse(call.args);
    } catch {
      throw invalidToolCall();
    }
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw invalidToolCall();
    }
    return { ...call, input: input as Record<string, unknown> };
  });
}

function serializeToolResult(result: unknown): string {
  try {
    const serialized = JSON.stringify(result);
    if (serialized === undefined) throw new Error("Tool result is not JSON serializable");
    return serialized;
  } catch {
    throw new BadGatewayException("租赁工具返回了无法处理的结果");
  }
}

function invalidToolCall(): BadGatewayException {
  return new BadGatewayException("聊天模型返回了无法处理的工具调用");
}
