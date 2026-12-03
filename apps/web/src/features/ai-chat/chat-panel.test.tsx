import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { ChatPanel } from "./chat-panel";
import { createChatStreams } from "./chat-streams";

// jsdom 尚未实现 Web Animations，Base UI 在测量滚动区时读取动画列表。
const originalAnimations = Element.prototype.getAnimations;
beforeAll(() => {
  Element.prototype.getAnimations = () => [];
});
afterAll(() => {
  if (originalAnimations) Element.prototype.getAnimations = originalAnimations;
  else Reflect.deleteProperty(Element.prototype, "getAnimations");
});
it("creates a private thread, sends Chinese text, and exposes the stop control", async () => {
  const id = crypto.randomUUID(),
    user = userEvent.setup(),
    streams = createChatStreams();
  const api = {
    list: vi.fn().mockResolvedValue({ items: [], page: 1, pageSize: 30, total: 0 }),
    create: vi.fn().mockResolvedValue({ id, title: "新会话" }),
    history: vi.fn().mockResolvedValue({ items: [], beforeSequence: null }),
    send: vi
      .fn()
      .mockImplementation(
        (_input, signal: AbortSignal) =>
          new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve())),
      ),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatPanel api={api} streams={streams} space="personal" identity="u" onClose={() => {}} />
    </QueryClientProvider>,
  );
  await user.click(await screen.findByRole("button", { name: "新建会话" }));
  await user.type(await screen.findByRole("textbox", { name: "消息" }), "你好");
  await user.click(screen.getByRole("button", { name: "发送" }));
  expect(api.send.mock.calls[0]?.[0]).toMatchObject({
    conversationId: id,
    text: "你好",
    space: "personal",
  });
  await user.click(await screen.findByRole("button", { name: "停止生成" }));
  await waitFor(() => expect(api.send.mock.calls[0]?.[1].aborted).toBe(true));
});

it("keeps a reply attached to the original thread when the user switches and closes the panel", async () => {
  const ids = [crypto.randomUUID(), crypto.randomUUID()];
  const items = ids.map((id, i) => ({
    id,
    title: i ? "第二个会话" : "第一个会话",
    updatedAt: "2026-12-01",
  }));
  const streams = createChatStreams(),
    user = userEvent.setup(),
    client = new QueryClient(),
    sent = Promise.withResolvers<void>();
  const api = {
    list: vi.fn().mockResolvedValue({ items, page: 1, pageSize: 30, total: 2 }),
    create: vi.fn(),
    history: vi.fn().mockResolvedValue({ items: [], beforeSequence: null }),
    send: vi
      .fn<import("@/services/ai-chat-api").AiChatApi["send"]>()
      .mockImplementation(async (_input, _signal, emit) => {
        emit({ type: "delta", text: "部分文字" });
        await sent.promise;
        emit({ type: "end", status: "completed" });
      }),
  };
  const { ChatLauncher } = await import("./chat-launcher");
  const session = {
    aiChatApi: api,
    chatStreams: streams,
  };
  render(
    <QueryClientProvider client={client}>
      <ChatLauncher identity="user" session={session} space="personal" />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: "打开聊天助手" }));
  await user.type(await screen.findByRole("textbox", { name: "消息" }), "你好");
  await user.click(screen.getByRole("button", { name: "发送" }));
  await screen.findByText("部分文字");
  await user.click(screen.getByRole("button", { name: "历史会话" }));
  await user.click(screen.getByRole("button", { name: "第二个会话" }));
  expect(screen.queryByText("部分文字")).toBeNull();
  await user.click(screen.getByRole("button", { name: "收起" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("button", { name: "打开聊天助手" })).toHaveFocus();
  expect(api.send.mock.calls[0]?.[1].aborted).toBe(false);
  await user.click(screen.getByRole("button", { name: "打开聊天助手" }));
  await user.click(screen.getByRole("button", { name: "历史会话" }));
  await user.click(screen.getByRole("button", { name: "第一个会话" }));
  await screen.findByText("部分文字");
  sent.resolve();
  await waitFor(() => expect(screen.queryByRole("button", { name: "停止生成" })).toBeNull());
});

it("shows the retry action without claiming there are no conversations after a list error", async () => {
  const api = {
    list: vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ items: [], page: 1, pageSize: 30, total: 0 }),
    create: vi.fn(),
    history: vi.fn(),
    send: vi.fn(),
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <ChatPanel
        api={api}
        streams={createChatStreams()}
        space="personal"
        identity="u"
        onClose={() => {}}
      />
    </QueryClientProvider>,
  );
  await screen.findByRole("alert");
  expect(screen.queryByText("还没有会话")).toBeNull();
  await user.click(screen.getByRole("button", { name: "历史会话" }));
  expect(screen.queryByText("暂无历史会话")).toBeNull();
  await user.click(screen.getByRole("button", { name: "重试" }));
  await screen.findByText("暂无历史会话");
});

it("keeps the draft when Enter is pressed before message history arrives", async () => {
  const thread = { id: crypto.randomUUID(), title: "草稿", updatedAt: "2026-12-01" };
  const history = Promise.withResolvers<{ items: []; beforeSequence: null }>();
  const api = {
    list: vi.fn().mockResolvedValue({ items: [thread], page: 1, pageSize: 30, total: 1 }),
    create: vi.fn(),
    history: vi.fn(() => history.promise),
    send: vi.fn().mockResolvedValue(undefined),
  };
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatPanel
        api={api}
        streams={createChatStreams()}
        space="personal"
        identity="u"
        onClose={() => {}}
      />
    </QueryClientProvider>,
  );
  const input = await screen.findByRole("textbox", { name: "消息" });
  await user.type(input, "保留草稿{Enter}");
  expect(api.send).not.toHaveBeenCalled();
  expect(input).toHaveValue("保留草稿");
  history.resolve({ items: [], beforeSequence: null });
  await screen.findByText("发送第一条消息，开始对话。");
  await user.keyboard("{Enter}");
  await waitFor(() => expect(api.send).toHaveBeenCalledOnce());
});

it("keeps composing Chinese text and supports Shift+Enter before sending", async () => {
  const api = {
    list: vi.fn().mockResolvedValue({
      items: [{ id: "thread", title: "中文会话" }],
      total: 1,
      page: 1,
      pageSize: 30,
    }),
    create: vi.fn(),
    history: vi.fn().mockResolvedValue({ items: [], beforeSequence: null }),
    send: vi.fn().mockResolvedValue(undefined),
  };
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatPanel
        api={api}
        streams={createChatStreams()}
        space="personal"
        identity="u"
        onClose={() => {}}
      />
    </QueryClientProvider>,
  );
  await screen.findByText("发送第一条消息，开始对话。");
  const input = screen.getByRole("textbox", { name: "消息" });
  await user.type(input, "第一行");
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
  await user.keyboard("{Shift>}{Enter}{/Shift}第二行");
  expect(api.send).not.toHaveBeenCalled();
  expect(input).toHaveValue("第一行\n第二行");
  await user.keyboard("{Enter}");
  await waitFor(() =>
    expect(api.send.mock.calls[0]?.[0]).toMatchObject({ text: "第一行\n第二行" }),
  );
});

it("keeps the open conversation and draft when another device reorders the list", async () => {
  const first = { id: crypto.randomUUID(), title: "当前会话", updatedAt: "2026-12-01" };
  const other = { ...first, id: crypto.randomUUID(), title: "其他设备会话" };
  const page = { items: [first, other], page: 1, pageSize: 30, total: 2 };
  const api = {
    list: vi
      .fn()
      .mockResolvedValueOnce(page)
      .mockResolvedValue({ ...page, items: [other, { ...first, title: "当前会话已更新" }] }),
    create: vi.fn(),
    history: vi.fn().mockResolvedValue({ items: [], beforeSequence: null }),
    send: vi.fn(),
  };
  const client = new QueryClient();
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <ChatPanel
        api={api}
        streams={createChatStreams()}
        space="personal"
        identity="u"
        onClose={() => {}}
      />
    </QueryClientProvider>,
  );
  await user.type(await screen.findByRole("textbox", { name: "消息" }), "正在编辑");
  await act(async () => {
    await client.invalidateQueries();
  });
  await screen.findByRole("heading", { name: "当前会话已更新" });
  expect(screen.getByRole("textbox", { name: "消息" })).toHaveValue("正在编辑");
});

it("uses platform chat for menu reset even when the administrator has selected an organization", async () => {
  const { pageChatSpace } = await import("./chat-launcher");
  expect(pageChatSpace("/system/menu-reset", "organization")).toBe("platform");
});

it("reuses the creation ID when retrying after a lost response", async () => {
  const user = userEvent.setup();
  const api = {
    list: vi.fn().mockResolvedValue({ items: [], page: 1, pageSize: 30, total: 0 }),
    create: vi
      .fn()
      .mockRejectedValueOnce(new Error("连接中断"))
      .mockImplementation(async (_space, id) => ({ id, title: "新会话", updatedAt: "2026-12-01" })),
    history: vi.fn().mockResolvedValue({ items: [], beforeSequence: null }),
    send: vi.fn(),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatPanel
        api={api}
        streams={createChatStreams()}
        space="personal"
        identity="u"
        onClose={() => {}}
      />
    </QueryClientProvider>,
  );
  await user.click(await screen.findByRole("button", { name: "开始对话" }));
  await screen.findByText("创建失败，请重试。");
  await user.click(screen.getByRole("button", { name: "新建会话" }));
  await screen.findByRole("textbox", { name: "消息" });
  expect(api.create.mock.calls[1]).toEqual(api.create.mock.calls[0]);
  await user.click(screen.getByRole("button", { name: "新建会话" }));
  await waitFor(() => expect(api.create).toHaveBeenCalledTimes(3));
  expect(api.create.mock.calls[2]?.[1]).not.toBe(api.create.mock.calls[0]?.[1]);
});

it("keeps the reader's position during streaming and resumes following on request", async () => {
  const finish = Promise.withResolvers<void>();
  const streams = createChatStreams();
  let appendReply: (text: string) => void = () => {};
  const api = {
    list: vi.fn().mockResolvedValue({
      items: [{ id: "thread", title: "会话" }],
      total: 1,
      page: 1,
      pageSize: 30,
    }),
    create: vi.fn(),
    history: vi.fn().mockResolvedValue({ items: [], beforeSequence: null }),
    send: vi
      .fn<import("@/services/ai-chat-api").AiChatApi["send"]>()
      .mockImplementation(async (_input, _signal, emit) => {
        appendReply = (text) => emit({ type: "delta", text });
        await finish.promise;
      }),
  };
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatPanel api={api} streams={streams} space="personal" identity="u" onClose={() => {}} />
    </QueryClientProvider>,
  );
  await screen.findByText("发送第一条消息，开始对话。");
  await user.type(screen.getByRole("textbox", { name: "消息" }), "提问{Enter}");
  const viewport = screen.getByRole("region", { name: "对话记录" });
  const replyRow = screen.getByRole("article", { name: "助手回复" }).parentElement as HTMLElement;
  Object.defineProperties(viewport, {
    scrollHeight: { value: 900 },
    clientHeight: { value: 300 },
    scrollTo: {
      value: ({ top }: ScrollToOptions) => {
        if (top !== undefined) viewport.scrollTop = top;
        fireEvent.scroll(viewport);
      },
    },
  });
  vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 400, 300));
  vi.spyOn(replyRow, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 50 - viewport.scrollTop, 400, 850),
  );
  fireEvent.wheel(viewport, { deltaY: -40 });
  viewport.scrollTop = 150;
  fireEvent.scroll(viewport);
  act(() => appendReply("新回复"));
  expect(viewport.scrollTop).toBe(150);
  const jumpToLatest = screen.getByRole("button", { name: "回到最新消息" });
  expect(jumpToLatest).not.toHaveAttribute("inert");
  await user.click(jumpToLatest);
  expect(viewport.scrollTop).toBe(viewport.scrollHeight - viewport.clientHeight);
  await waitFor(() => expect(jumpToLatest).toHaveAttribute("inert"));
  finish.resolve();
  await waitFor(() => expect(screen.queryByRole("button", { name: "停止生成" })).toBeNull());
});
