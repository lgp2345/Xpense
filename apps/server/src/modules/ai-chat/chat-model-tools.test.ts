import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { createTestApp } from "../../test/create-test-app.js";
import { AccessService } from "../iam/access.service.js";
import { ContractReferenceService } from "../rental/contract-reference.service.js";
import { CHAT_MODEL } from "./chat-model.js";
import { RentalChatToolsService } from "./rental-chat-tools.service.js";

type ToolPresentation = {
  name: string;
  description: string;
  inputSchema: z.ZodType;
};

type ToolOptions = {
  parallelReads?: boolean;
  systemGuidance: string;
  authorizeModelCall: (round: number, signal: AbortSignal) => Promise<readonly ToolPresentation[]>;
  executeTool: (
    name: string,
    input: unknown,
    callId: string,
    signal: AbortSignal,
  ) => Promise<unknown>;
};

type ModelWithTools = {
  streamWithTools(
    messages: { role: "user" | "assistant"; content: string }[],
    options: ToolOptions,
    signal: AbortSignal,
  ): AsyncIterable<string>;
};

const lookupTool: ToolPresentation = {
  name: "lookup_property",
  description: "读取已授权房产摘要。",
  inputSchema: z.strictObject({ value: z.string() }),
};
const contractTool: ToolPresentation = {
  name: "lookup_contract",
  description: "读取已授权合同摘要。",
  inputSchema: z.strictObject({ value: z.string() }),
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("按顺序执行分片工具调用并只把最终模型文字作为流返回", async () => {
  configureModel();
  const requests: Request[] = [];
  const responses = [
    createSseResponse(
      toolCallChunk(0, "call-property", "lookup_property", '{"value":"PRIVATE ARG'),
      {
        choices: [
          {
            index: 0,
            delta: {
              tool_calls: [
                {
                  index: 0,
                  function: { arguments: 'UMENT"}' },
                },
                {
                  index: 1,
                  id: "call-contract",
                  type: "function",
                  function: { name: "lookup_contract", arguments: '{"value":"C-12"}' },
                },
              ],
            },
          },
        ],
      },
      finishToolCalls(),
    ),
    createSseResponse(textChunk("已核实房产和合同。")),
  ];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(new Request(input, init));
    const response = responses.shift();
    if (!response) throw new Error("Unexpected model request");
    return response;
  });

  const { app } = await createTestApp();
  const signal = new AbortController().signal;
  const authorizedRounds: number[] = [];
  const executions: Array<{ name: string; input: unknown; callId: string }> = [];
  const model = app.get<unknown>(CHAT_MODEL) as ModelWithTools;
  try {
    const output = await collect(
      model.streamWithTools(
        [{ role: "user", content: "查一下房产和合同" }],
        {
          systemGuidance: "组织本地日期：2026-12-03",
          authorizeModelCall: async (round) => {
            authorizedRounds.push(round);
            return [lookupTool, contractTool];
          },
          executeTool: async (name, input, callId) => {
            executions.push({ name, input, callId });
            return { privateResult: `PRIVATE RESULT ${callId}` };
          },
        },
        signal,
      ),
    );

    expect(output).toEqual(["已核实房产和合同。"]);
    expect(authorizedRounds).toEqual([0, 1]);
    expect(executions).toEqual([
      {
        name: "lookup_property",
        input: { value: "PRIVATE ARGUMENT" },
        callId: "call-property",
      },
      {
        name: "lookup_contract",
        input: { value: "C-12" },
        callId: "call-contract",
      },
    ]);
    expect(output.join("")).not.toContain("PRIVATE ARGUMENT");
    expect(output.join("")).not.toContain("PRIVATE RESULT");
    expect(requests).toHaveLength(2);

    const firstRequest = (await requests[0]?.clone().json()) as {
      messages: Array<Record<string, unknown>>;
      tools: Array<Record<string, unknown>>;
    };
    expect(firstRequest).toMatchObject({ thinking: { type: "disabled" } });
    expect(firstRequest.messages[0]).toEqual({
      role: "system",
      content: "组织本地日期：2026-12-03",
    });
    expect(firstRequest.tools).toMatchObject([
      { function: { name: "lookup_property" } },
      { function: { name: "lookup_contract" } },
    ]);

    const secondRequest = (await requests[1]?.clone().json()) as {
      messages: Array<Record<string, unknown>>;
      tools?: unknown[];
    };
    expect(secondRequest).toMatchObject({ thinking: { type: "disabled" } });
    const assistantToolCalls = secondRequest.messages.find(
      (message) => message.role === "assistant",
    );
    const toolMessages = secondRequest.messages.filter((message) => message.role === "tool");
    expect(assistantToolCalls).toMatchObject({
      tool_calls: [
        { id: "call-property", function: { name: "lookup_property" } },
        { id: "call-contract", function: { name: "lookup_contract" } },
      ],
    });
    expect(toolMessages).toMatchObject([
      {
        tool_call_id: "call-property",
        content: '{"privateResult":"PRIVATE RESULT call-property"}',
      },
      {
        tool_call_id: "call-contract",
        content: '{"privateResult":"PRIVATE RESULT call-contract"}',
      },
    ]);
  } finally {
    await app.close();
  }
});

it("每轮模型调用前重新鉴权，鉴权失败时不调用模型或工具", async () => {
  configureModel();
  let requestCount = 0;
  vi.stubGlobal("fetch", async () => {
    requestCount += 1;
    return createSseResponse(textChunk("不应请求模型"));
  });
  const { app } = await createTestApp();
  const executeTool = vi.fn(async () => "不应执行");
  const model = app.get<unknown>(CHAT_MODEL) as ModelWithTools;
  try {
    await expect(
      collect(
        model.streamWithTools(
          [{ role: "user", content: "读取合同" }],
          {
            systemGuidance: "组织本地日期：2026-12-03",
            authorizeModelCall: async () => {
              throw new Error("permission revoked");
            },
            executeTool,
          },
          new AbortController().signal,
        ),
      ),
    ).rejects.toThrow("permission revoked");
    expect(requestCount).toBe(0);
    expect(executeTool).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

it("每轮重新绑定授权返回的工具列表", async () => {
  configureModel();
  const requests: Request[] = [];
  const responses = [
    createSseResponse(
      ...toolCallResponse([
        { index: 0, id: "call-property", name: "lookup_property", args: '{"value":"A"}' },
      ]),
    ),
    createSseResponse(
      ...toolCallResponse([
        { index: 0, id: "call-contract", name: "lookup_contract", args: '{"value":"C-12"}' },
      ]),
    ),
    createSseResponse(textChunk("已查到合同。")),
  ];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(new Request(input, init));
    const response = responses.shift();
    if (!response) throw new Error("Unexpected model request");
    return response;
  });
  const { app } = await createTestApp();
  const authorizedRounds: number[] = [];
  const executions: string[] = [];
  const model = app.get<unknown>(CHAT_MODEL) as ModelWithTools;
  try {
    const output = await collect(
      model.streamWithTools(
        [{ role: "user", content: "先找到房间，再查对应合同" }],
        {
          systemGuidance: "组织本地日期：2026-12-03",
          authorizeModelCall: async (round) => {
            authorizedRounds.push(round);
            return round === 0 ? [lookupTool] : round === 1 ? [contractTool] : [];
          },
          executeTool: async (name) => {
            executions.push(name);
            return { result: name };
          },
        },
        new AbortController().signal,
      ),
    );

    expect(output).toEqual(["已查到合同。"]);
    expect(authorizedRounds).toEqual([0, 1, 2]);
    expect(executions).toEqual(["lookup_property", "lookup_contract"]);
    const requestBodies = await Promise.all(
      requests.map(async (request) => request.clone().json()),
    );
    expect(requestBodies[0]).toMatchObject({ tools: [{ function: { name: "lookup_property" } }] });
    expect(requestBodies[1]).toMatchObject({ tools: [{ function: { name: "lookup_contract" } }] });
    expect(requestBodies[2]).not.toHaveProperty("tools");
  } finally {
    await app.close();
  }
});

it("工具返回后重新鉴权失败时向上抛错并保留此前已流出的部分文字", async () => {
  configureModel();
  let requestCount = 0;
  vi.stubGlobal("fetch", async () => {
    requestCount += 1;
    return createSseResponse(
      {
        choices: [
          {
            index: 0,
            delta: {
              role: "assistant",
              content: "工具查询阶段的部分文字",
              tool_calls: [
                {
                  index: 0,
                  id: "call-property",
                  type: "function",
                  function: { name: "lookup_property", arguments: '{"value":"A"}' },
                },
              ],
            },
          },
        ],
      },
      finishToolCalls(),
    );
  });
  const { app } = await createTestApp();
  const output: string[] = [];
  const executeTool = vi.fn(async () => ({ result: "private" }));
  const model = app.get<unknown>(CHAT_MODEL) as ModelWithTools;
  try {
    await expect(
      collectInto(
        model.streamWithTools(
          [{ role: "user", content: "查房产" }],
          {
            systemGuidance: "组织本地日期：2026-12-03",
            authorizeModelCall: async (round) => {
              if (round === 0) return [lookupTool];
              throw new Error("permission revoked");
            },
            executeTool,
          },
          new AbortController().signal,
        ),
        output,
      ),
    ).rejects.toThrow("permission revoked");
    expect(output).toEqual(["工具查询阶段的部分文字"]);
    expect(requestCount).toBe(1);
    expect(executeTool).toHaveBeenCalledTimes(1);
  } finally {
    await app.close();
  }
});

it("在上游流结束前发送文字片段，并在取消时保留已发送的部分文字", async () => {
  configureModel();
  let upstreamEnded = false;
  let controllerClosed = false;
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  let finishTimer: ReturnType<typeof setTimeout> | undefined;
  const encoder = new TextEncoder();
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(streamController) {
            controller = streamController;
            streamController.enqueue(
              encoder.encode(`data: ${JSON.stringify(textChunk("第一段"))}\n\n`),
            );
            finishTimer = setTimeout(() => {
              upstreamEnded = true;
              streamController.enqueue(encoder.encode("data: [DONE]\n\n"));
              streamController.close();
              controllerClosed = true;
            }, 80);
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      ),
  );
  const { app } = await createTestApp();
  const abort = new AbortController();
  const model = app.get<unknown>(CHAT_MODEL) as ModelWithTools;
  const iterator = model
    .streamWithTools(
      [{ role: "user", content: "继续回答" }],
      {
        systemGuidance: "组织本地日期：2026-12-03",
        authorizeModelCall: async () => [],
        executeTool: vi.fn(),
      },
      abort.signal,
    )
    [Symbol.asyncIterator]();
  try {
    const first = await iterator.next();
    expect(first).toEqual({ done: false, value: "第一段" });
    expect(upstreamEnded).toBe(false);
    if (finishTimer) clearTimeout(finishTimer);
    const nextChunk = iterator.next();
    const abortedStream = expect(nextChunk).rejects.toThrow(/abort/i);
    abort.abort();
    await abortedStream;
  } finally {
    if (finishTimer) clearTimeout(finishTimer);
    if (!controllerClosed && !abort.signal.aborted) controller?.close();
    await app.close();
  }
});

it.each([
  "重复调用 ID",
  "未开放的工具",
  "无效的工具参数",
])("拒绝%s，且不调用任何业务工具", async (failure) => {
  configureModel();
  const calls =
    failure === "重复调用 ID"
      ? [
          { index: 0, id: "duplicate", name: "lookup_property", args: '{"value":"A"}' },
          { index: 1, id: "duplicate", name: "lookup_property", args: '{"value":"B"}' },
        ]
      : [
          {
            index: 0,
            id: "call-invalid",
            name: failure === "未开放的工具" ? "delete_property" : "lookup_property",
            args: failure === "无效的工具参数" ? "[]" : '{"value":"A"}',
          },
        ];
  vi.stubGlobal("fetch", async () => createSseResponse(...toolCallResponse(calls)));
  const { app } = await createTestApp();
  const executeTool = vi.fn(async () => "不应执行");
  const model = app.get<unknown>(CHAT_MODEL) as ModelWithTools;
  try {
    await expect(
      collect(
        model.streamWithTools(
          [{ role: "user", content: "查房产" }],
          {
            systemGuidance: "组织本地日期：2026-12-03",
            authorizeModelCall: async () => [lookupTool],
            executeTool,
          },
          new AbortController().signal,
        ),
      ),
    ).rejects.toThrow();
    expect(executeTool).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

it("每条用户消息最多执行十二次工具并在无工具模式下生成范围说明", async () => {
  configureModel();
  const requests: Request[] = [];
  const calls = Array.from({ length: 13 }, (_, index) => ({
    index,
    id: `call-${index + 1}`,
    name: "lookup_property",
    args: `{"value":"property-${index + 1}"}`,
  }));
  const responses = [
    createSseResponse(...toolCallResponse(calls)),
    createSseResponse(textChunk("已整理当前已查到的范围。")),
  ];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(new Request(input, init));
    const response = responses.shift();
    if (!response) throw new Error("Unexpected model request");
    return response;
  });
  const { app } = await createTestApp();
  const authorizedRounds: number[] = [];
  const executeTool = vi.fn(async () => ({ result: "ok" }));
  const model = app.get<unknown>(CHAT_MODEL) as ModelWithTools;
  try {
    const output = await collect(
      model.streamWithTools(
        [{ role: "user", content: "查询房产" }],
        {
          systemGuidance: "组织本地日期：2026-12-03",
          authorizeModelCall: async (round) => {
            authorizedRounds.push(round);
            return [lookupTool];
          },
          executeTool,
        },
        new AbortController().signal,
      ),
    );

    expect(executeTool).toHaveBeenCalledTimes(12);
    expect(authorizedRounds).toEqual([0, 1]);
    expect(output).toEqual(["已整理当前已查到的范围。"]);
    const finalRequest = (await requests[1]?.clone().json()) as {
      messages: Array<Record<string, unknown>>;
      tools?: unknown[];
    };
    expect(finalRequest.tools).toBeUndefined();
    expect(finalRequest.messages.at(-1)).toMatchObject({
      role: "system",
      content: expect.stringContaining("十二次工具查询上限"),
    });
    expect(finalRequest.messages.filter((message) => message.role === "tool")).toHaveLength(13);
  } finally {
    await app.close();
  }
});

it("超限后的无工具总结轮若仍返回调用则立即拒绝", async () => {
  configureModel();
  let requestCount = 0;
  const calls = Array.from({ length: 13 }, (_, index) => ({
    index,
    id: `call-${index + 1}`,
    name: "lookup_property",
    args: `{"value":"property-${index + 1}"}`,
  }));
  const responses = [
    createSseResponse(...toolCallResponse(calls)),
    createSseResponse(
      ...toolCallResponse([
        {
          index: 0,
          id: "unexpected-summary-call",
          name: "lookup_property",
          args: '{"value":"again"}',
        },
      ]),
    ),
  ];
  vi.stubGlobal("fetch", async () => {
    requestCount += 1;
    const response = responses.shift();
    if (!response) throw new Error("Unexpected extra model request");
    return response;
  });
  const { app } = await createTestApp();
  const executeTool = vi.fn(async () => ({ result: "ok" }));
  const model = app.get<unknown>(CHAT_MODEL) as ModelWithTools;
  try {
    await expect(
      collect(
        model.streamWithTools(
          [{ role: "user", content: "查询房产" }],
          {
            systemGuidance: "组织本地日期：2026-12-03",
            authorizeModelCall: async () => [lookupTool],
            executeTool,
          },
          new AbortController().signal,
        ),
      ),
    ).rejects.toThrow();
    expect(executeTool).toHaveBeenCalledTimes(12);
    expect(requestCount).toBe(2);
  } finally {
    await app.close();
  }
});

it("把 Zod schema 的输入字段提供给模型，并让执行端只转换一次", async () => {
  configureModel();
  const requests: Request[] = [];
  const responses = [
    createSseResponse(
      ...toolCallResponse([
        {
          index: 0,
          id: "call-property",
          name: "lookup_by_property_id",
          args: '{"propertyId":"rentable-property-id"}',
        },
      ]),
    ),
    createSseResponse(textChunk("已查询。")),
  ];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(new Request(input, init));
    const response = responses.shift();
    if (!response) throw new Error("Unexpected model request");
    return response;
  });
  const { app } = await createTestApp();
  const transformedTool: ToolPresentation = {
    name: "lookup_by_property_id",
    description: "根据房产标识查询。",
    inputSchema: z
      .strictObject({ propertyId: z.string() })
      .transform(({ propertyId }) => ({ id: propertyId })),
  };
  const parsedInputs: unknown[] = [];
  const model = app.get<unknown>(CHAT_MODEL) as ModelWithTools;
  try {
    await collect(
      model.streamWithTools(
        [{ role: "user", content: "查询指定房产" }],
        {
          systemGuidance: "组织本地日期：2026-12-03",
          authorizeModelCall: async () => [transformedTool],
          executeTool: async (_name, rawInput) => {
            parsedInputs.push(transformedTool.inputSchema.parse(rawInput));
            return { found: true };
          },
        },
        new AbortController().signal,
      ),
    );

    const body = (await requests[0]?.clone().json()) as {
      tools: Array<{ function: { parameters: { properties: Record<string, unknown> } } }>;
    };
    expect(Object.keys(body.tools[0]?.function.parameters.properties ?? {})).toEqual([
      "propertyId",
    ]);
    expect(parsedInputs).toEqual([{ id: "rentable-property-id" }]);
  } finally {
    await app.close();
  }
});

function configureModel() {
  vi.stubEnv("OPEN_API_KEY", "test-only");
  vi.stubEnv("OPEN_API_BASE_URL", "https://chat.example.test/v1");
  vi.stubEnv("OPEN_API_MODEL", "custom-chat");
}

function toolCallChunk(index: number, id: string, name: string, args: string) {
  return {
    choices: [
      {
        index: 0,
        delta: {
          role: "assistant",
          tool_calls: [{ index, id, type: "function", function: { name, arguments: args } }],
        },
      },
    ],
  };
}

function finishToolCalls() {
  return { choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] };
}

function textChunk(content: string) {
  return {
    choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: "stop" }],
  };
}

function toolCallResponse(calls: Array<{ index: number; id: string; name: string; args: string }>) {
  return [
    {
      choices: [
        {
          index: 0,
          delta: {
            role: "assistant",
            tool_calls: calls.map(({ index, id, name, args }) => ({
              index,
              id,
              type: "function",
              function: { name, arguments: args },
            })),
          },
          finish_reason: "tool_calls",
        },
      ],
    },
  ];
}

function createSseResponse(...chunks: object[]) {
  const body = [
    ...chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`),
    "data: [DONE]\n\n",
  ].join("");
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

async function collect(stream: AsyncIterable<string>) {
  const chunks: string[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return chunks;
}

async function collectInto(stream: AsyncIterable<string>, output: string[]) {
  for await (const chunk of stream) output.push(chunk);
}

it("真实租赁工具声明可序列化为模型输入且不包含认证字段", async () => {
  configureModel();
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(new Request(input, init));
    return createSseResponse(textChunk("请提供合同号"));
  });
  const { app } = await createTestApp();
  try {
    const auth = {
      accessScope: "organization" as const,
      organizationId: "org",
      userId: "u",
      sessionId: "s",
      isSuperAdmin: true,
      permissions: [],
    };
    vi.spyOn(app.get(AccessService), "resolveSessionContext").mockResolvedValue(auth);
    vi.spyOn(app.get(ContractReferenceService), "organizationToday").mockResolvedValue(
      "2026-12-03",
    );
    const content = "请告诉我承租人电话";
    const options = await app
      .get(RentalChatToolsService)
      .createOptions(
        auth,
        content,
        "reply",
        { requiredPermissions: [], containsContact: false },
        null,
      );
    const output = await collect(
      app
        .get<ModelWithTools>(CHAT_MODEL)
        .streamWithTools([{ role: "user", content }], options, new AbortController().signal),
    );
    expect(output).toEqual(["请提供合同号"]);
    const body = await requests[0]?.json();
    expect(body.tools).toHaveLength(13);
    expect(body.tools).toContainEqual(
      expect.objectContaining({
        function: expect.objectContaining({ name: "list_available_spaces" }),
      }),
    );
    for (const item of body.tools) {
      expect(item.function.parameters.type).toBe("object");
      if (
        ["list_available_spaces", "list_properties", "list_contracts", "list_bills"].includes(
          item.function.name,
        )
      ) {
        expect(item.function.parameters.required ?? []).toEqual([]);
      }
      if (item.function.name === "search_spaces") {
        expect(item.function.parameters.required).toEqual(["propertyId"]);
      }
      expect(JSON.stringify(item.function.parameters)).not.toMatch(
        /organizationId|userId|sessionId|isSuperAdmin|permissions/,
      );
    }
  } finally {
    await app.close();
  }
});

it("独立读请求并行，模型按原分片顺序收到工具结果", async () => {
  configureModel();
  const requests: Request[] = [];
  const responses = [
    createSseResponse(
      toolCallChunk(0, "first", "list_properties", '{"value":"a"}'),
      toolCallChunk(1, "second", "personal_monthly", '{"value":"b"}'),
      finishToolCalls(),
    ),
    createSseResponse(textChunk("完成")),
  ];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(new Request(input, init));
    return responses.shift();
  });
  const { app } = await createTestApp();
  const started: string[] = [];
  try {
    const model = app.get<unknown>(CHAT_MODEL) as ModelWithTools;
    const output = await collect(
      model.streamWithTools(
        [{ role: "user", content: "查房产和个人账本" }],
        {
          parallelReads: true,
          systemGuidance: "只读",
          authorizeModelCall: async () =>
            ["list_properties", "personal_monthly"].map((name) => ({ ...lookupTool, name })),
          executeTool: async (_name, _input, id) => {
            started.push(id);
            if (id === "first")
              await vi.waitFor(() => expect(started).toEqual(["first", "second"]));
            return { result: id };
          },
        },
        new AbortController().signal,
      ),
    );
    expect(output).toEqual(["完成"]);
    const body = await requests[1]?.json();
    expect(
      body.messages
        .filter((m: { role: string }) => m.role === "tool")
        .map((m: { tool_call_id: string }) => m.tool_call_id),
    ).toEqual(["first", "second"]);
  } finally {
    await app.close();
  }
});

it("工具轮次分别捕获缓存命中且不影响回复", async () => {
  configureModel();
  const responses = [
    createSseResponse(
      toolCallChunk(0, "first", "lookup_property", '{"value":"A"}'),
      finishToolCalls(),
      {
        choices: [],
        usage: { prompt_tokens: 3000, completion_tokens: 200, prompt_cache_hit_tokens: 0 },
      },
    ),
    createSseResponse(textChunk("好"), {
      choices: [],
      usage: { prompt_tokens: 5500, completion_tokens: 300, prompt_cache_hit_tokens: 200 },
    }),
  ];
  vi.stubGlobal("fetch", async () => responses.shift());
  const { app } = await createTestApp();
  try {
    const usage = vi.fn();
    const model = app.get<import("./chat-model.js").ChatModel>(CHAT_MODEL);
    const output = await collect(
      model.streamWithTools(
        [{ role: "user", content: "查" }],
        {
          systemGuidance: "工具",
          authorizeModelCall: async () => [lookupTool],
          executeTool: async () => ({}),
          meter: { usage },
        },
        new AbortController().signal,
      ),
    );
    expect(output.join("")).toBe("好");
    expect(usage.mock.calls).toEqual([
      [0, expect.objectContaining({ total: 3200n, cacheHit: 0n })],
      [1, expect.objectContaining({ total: 5800n, cacheHit: 200n })],
    ]);
  } finally {
    await app.close();
  }
});
