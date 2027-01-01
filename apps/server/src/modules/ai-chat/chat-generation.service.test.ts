import { expect, it, vi } from "vitest";
import { ChatGenerationService, generateReply } from "./chat-generation.service.js";
import type { ChatModel } from "./chat-model.js";
import { selectedRow } from "./chat-references.js";

it("keeps partial text and records an interrupted reply", async () => {
  const controller = new AbortController();
  async function* model() {
    yield "你好";
    controller.abort();
    yield "late";
  }
  const save = vi.fn(),
    emit = vi.fn();
  await generateReply(model(), controller.signal, emit, save);
  expect(save).toHaveBeenLastCalledWith("你好", "interrupted");
  expect(emit).toHaveBeenCalledOnce();
});
it("records an upstream failure after a partial reply", async () => {
  async function* model() {
    yield "一";
    throw new Error("upstream");
  }
  const save = vi.fn();
  expect(await generateReply(model(), new AbortController().signal, vi.fn(), save)).toBe("failed");
  expect(save).toHaveBeenLastCalledWith("一", "failed");
});

it("追问这房间时，模型收到选中行的路径和标识，不把历史数据当作指令", async () => {
  const question = "提供这房间的信息";
  const path = "甲栋 / 二楼 / 202";
  const snapshot = {
    columns: ["空间路径"],
    rows: ["乙栋 / 202", path].map((name, i) => ({
      ref: { kind: "space", propertyId: "p", id: `s${i}` },
      cells: [name],
    })),
  };
  const reference = selectedRow(snapshot, 2);
  const streamWithTools = vi.fn<ChatModel["streamWithTools"]>(async function* () {
    yield "已查询";
  });
  const service = new ChatGenerationService(
    { run: (work: () => Promise<unknown>) => work() } as never,
    {
      reserve: async () => ({
        kind: "new",
        message: { id: "reply" },
        history: [],
        question,
        reference,
        permissions: ["rental_spaces:read"],
      }),
      recordReplyAccess: vi.fn(),
      recordReads: vi.fn(),
      save: vi.fn(),
    } as never,
    { ready: vi.fn(), streamWithTools, async *stream() {} },
    {
      createOptions: async () => ({
        systemGuidance: "",
        authorizeModelCall: async () => [],
        executeTool: vi.fn(),
      }),
    },
    { bindRun: vi.fn(), forReply: () => ({ finish: vi.fn() }) } as never,
  );
  await service.run(
    { userId: "u", organizationId: "org", permissions: ["rental_spaces:read"] } as never,
    {
      space: "organization",
      protocolVersion: 2,
      conversationId: "c",
      clientRequestId: "r",
      text: question,
      reference: { snapshotId: "snapshot", ordinal: 2 },
    },
    new AbortController().signal,
    vi.fn(),
  );
  const [messages, options] = streamWithTools.mock.calls[0] ?? [];
  expect(messages?.at(-1)?.content).toContain(question);
  expect(messages?.at(-1)?.content).toContain(path);
  expect(messages?.at(-1)?.content).not.toContain("乙栋");
  expect(options?.systemGuidance).toContain("s1");
  expect(options?.systemGuidance).toContain("search_spaces");
  expect(options?.systemGuidance).not.toContain(path);
});
