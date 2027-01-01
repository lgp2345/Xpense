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
    tasks: {
      trace: vi.fn(),
      removeConversation: vi.fn(),
      batch: vi.fn(),
      batches: vi.fn().mockResolvedValue([]),
      control: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      confirm: vi.fn(),
      update: vi.fn(),
      restore: vi.fn(),
    },
    stop: vi.fn().mockResolvedValue({ stopped: true }),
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
  expect(
    screen.queryByRole("button", { name: /上传|下载|麦克风|推荐问题|斜杠|查看调试摘要/ }),
  ).toBeNull();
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
    tasks: {
      trace: vi.fn(),
      removeConversation: vi.fn(),
      batch: vi.fn(),
      batches: vi.fn().mockResolvedValue([]),
      control: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      confirm: vi.fn(),
      update: vi.fn(),
      restore: vi.fn(),
    },
    stop: vi.fn().mockResolvedValue({ stopped: true }),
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
  // 切回时由服务端确认这条生成中的回复仍可见。
  const refreshed = Promise.withResolvers<unknown>();
  api.history.mockReturnValueOnce(refreshed.promise);
  await user.click(screen.getByRole("button", { name: "第一个会话" }));
  expect(screen.queryByText("部分文字")).toBeNull();
  expect(api.history).toHaveBeenLastCalledWith("personal", ids[0], undefined, expect.anything());
  refreshed.resolve({
    items: [
      {
        id: crypto.randomUUID(),
        clientRequestId: api.send.mock.calls[0]?.[0].clientRequestId,
        role: "assistant",
        sequence: 2,
        status: "generating",
        content: "部分文字",
      },
    ],
    beforeSequence: null,
  });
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
    tasks: {
      trace: vi.fn(),
      removeConversation: vi.fn(),
      batch: vi.fn(),
      batches: vi.fn().mockResolvedValue([]),
      control: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      confirm: vi.fn(),
      update: vi.fn(),
      restore: vi.fn(),
    },
    stop: vi.fn().mockResolvedValue({ stopped: true }),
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
    tasks: {
      trace: vi.fn(),
      removeConversation: vi.fn(),
      batch: vi.fn(),
      batches: vi.fn().mockResolvedValue([]),
      control: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      confirm: vi.fn(),
      update: vi.fn(),
      restore: vi.fn(),
    },
    stop: vi.fn().mockResolvedValue({ stopped: true }),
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
    tasks: {
      trace: vi.fn(),
      removeConversation: vi.fn(),
      batch: vi.fn(),
      batches: vi.fn().mockResolvedValue([]),
      control: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      confirm: vi.fn(),
      update: vi.fn(),
      restore: vi.fn(),
    },
    stop: vi.fn().mockResolvedValue({ stopped: true }),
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
    tasks: {
      trace: vi.fn(),
      removeConversation: vi.fn(),
      batch: vi.fn(),
      batches: vi.fn().mockResolvedValue([]),
      control: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      confirm: vi.fn(),
      update: vi.fn(),
      restore: vi.fn(),
    },
    stop: vi.fn().mockResolvedValue({ stopped: true }),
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
    tasks: {
      trace: vi.fn(),
      removeConversation: vi.fn(),
      batch: vi.fn(),
      batches: vi.fn().mockResolvedValue([]),
      control: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      confirm: vi.fn(),
      update: vi.fn(),
      restore: vi.fn(),
    },
    stop: vi.fn().mockResolvedValue({ stopped: true }),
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
    tasks: {
      trace: vi.fn(),
      removeConversation: vi.fn(),
      batch: vi.fn(),
      batches: vi.fn().mockResolvedValue([]),
      control: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      confirm: vi.fn(),
      update: vi.fn(),
      restore: vi.fn(),
    },
    stop: vi.fn().mockResolvedValue({ stopped: true }),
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

function historyPanel(space: "personal" | "organization" = "organization") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const streams = createChatStreams();
  const items = ["甲会话", "乙会话"].map((title) => ({ id: crypto.randomUUID(), title }));
  const page = (content: string, beforeSequence: number | null = null) => ({
    items: [
      {
        id: crypto.randomUUID(),
        clientRequestId: crypto.randomUUID(),
        role: "assistant",
        sequence: 2,
        status: "completed",
        content,
      },
    ],
    beforeSequence,
  });
  const api = {
    list: vi.fn().mockResolvedValue({ items, total: 2, page: 1, pageSize: 30 }),
    create: vi.fn(),
    history: vi.fn().mockResolvedValue(page("当前无权查看")),
    tasks: {
      trace: vi.fn(),
      removeConversation: vi.fn(),
      batch: vi.fn(),
      batches: vi.fn().mockResolvedValue([]),
      control: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      confirm: vi.fn(),
      update: vi.fn(),
      restore: vi.fn(),
    },
    stop: vi.fn().mockResolvedValue({ stopped: true }),
    send: vi.fn(),
  };
  const onClose = vi.fn();
  const panel = (visible: boolean, canDebug = false) => (
    <QueryClientProvider client={client}>
      <ChatPanel
        visible={visible}
        canDebug={canDebug}
        identity="用户"
        space={space}
        api={api}
        streams={streams}
        onClose={onClose}
      />
    </QueryClientProvider>
  );
  return { api, panel, page, onClose };
}

it.each([
  [false, "向助手提问…（Shift + Enter 换行）"],
  [true, "向助手提问…"],
] as const)("聊天输入框仅在桌面端占位文案中提示换行，主指针为触控 %s", async (touch, placeholder) => {
  const matchMedia = window.matchMedia.bind(window);
  const media = vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...matchMedia(query),
    matches: touch && query === "(pointer: coarse)",
  }));
  try {
    const { panel } = historyPanel();
    render(panel(true));
    const input = await screen.findByRole("textbox", { name: "消息" });
    expect(input).toHaveAttribute("placeholder", placeholder);
    expect(screen.queryByRole("button", { name: "输入快捷键" })).toBeNull();
    expect(screen.queryByText(/Shift \+ Enter/)).toBeNull();
  } finally {
    media.mockRestore();
  }
});

it.each([
  "personal",
  "organization",
] as const)("%s 会话重开立即隐藏所有旧分页，刷新失败可重试并保留草稿", async (space) => {
  const { api, panel, page } = historyPanel(space);
  const pending = Promise.withResolvers<unknown>();
  api.history
    .mockResolvedValueOnce(page("旧金额", 2))
    .mockResolvedValueOnce(page("更早金额"))
    .mockReturnValueOnce(pending.promise);
  const view = render(panel(true));
  await screen.findByText("旧金额");
  fireEvent.click(screen.getByText("加载更早消息"));
  await screen.findByText("更早金额");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "草稿" } });
  view.rerender(panel(false));
  view.rerender(panel(true));
  expect(screen.queryByText(/旧金额|更早金额/)).toBeNull();
  expect(screen.getByLabelText("正在加载消息")).toBeTruthy();
  pending.reject(new Error("offline"));
  fireEvent.click(await screen.findByText("重试"));
  await screen.findByText("当前无权查看");
  expect(screen.getByDisplayValue("草稿")).toBeTruthy();
  expect(screen.queryByText(/旧金额|更早金额/)).toBeNull();
});

it.each([
  "personal",
  "organization",
] as const)("%s 重开时仍能停止后台生成，旧流迟到和结束都不能覆盖服务端裁剪", async (space) => {
  const { api, panel } = historyPanel(space);
  let late = () => {};
  api.send.mockImplementation(async (_input, signal: AbortSignal, emit) => {
    emit({ type: "delta", text: "旧流金额" });
    late = () => emit({ type: "delta", text: "迟到内容" });
    await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));
  });
  const view = render(panel(true));
  await screen.findByText("当前无权查看");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "查询" } });
  fireEvent.click(screen.getByRole("button", { name: "发送" }));
  await screen.findByText("旧流金额");
  view.rerender(panel(false));
  view.rerender(panel(true));
  expect(screen.queryByText("旧流金额")).toBeNull();
  await screen.findByText("当前无权查看");
  act(late);
  expect(screen.queryByText(/旧流金额|迟到内容/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "停止生成" }));
  await waitFor(() => expect(api.send.mock.calls[0]?.[1].aborted).toBe(true));
  expect(screen.queryByText(/旧流金额|迟到内容/)).toBeNull();
});

it("切回组织会话等待新历史，忽略旧请求的迟到结果", async () => {
  const { api, panel, page } = historyPanel();
  const old = Promise.withResolvers<unknown>();
  api.history.mockReturnValueOnce(old.promise).mockResolvedValueOnce(page("乙内容"));
  render(panel(true));
  await waitFor(() => expect(api.history).toHaveBeenCalledOnce());
  for (const title of ["乙会话", "甲会话"]) {
    fireEvent.click(screen.getByRole("button", { name: "历史会话" }));
    fireEvent.click(screen.getByRole("button", { name: title }));
    if (title === "乙会话") await screen.findByText("乙内容");
  }
  await act(async () => old.resolve(page("过期金额")));
  await screen.findByText("当前无权查看");
  expect(screen.queryByText("过期金额")).toBeNull();
});

it("键盘收起再打开时已结束的回复不能覆盖重新鉴权结果", async () => {
  const { ChatLauncher } = await import("./chat-launcher");
  const { api, page } = historyPanel();
  const user = userEvent.setup();
  api.history.mockResolvedValueOnce(page("原记录")).mockResolvedValueOnce(page("旧回复金额"));
  api.send.mockImplementation(async (input, _signal, emit) => {
    emit({
      type: "start",
      messageId: crypto.randomUUID(),
      conversationId: input.conversationId,
      clientRequestId: input.clientRequestId,
    });
    emit({ type: "delta", text: "旧回复金额" });
    emit({ type: "end", status: "completed" });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatLauncher
        identity="用户"
        space="organization"
        session={{ aiChatApi: api, chatStreams: createChatStreams() }}
      />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: "打开聊天助手" }));
  await screen.findByText("原记录");
  await user.type(screen.getByRole("textbox"), "查账单{Enter}");
  await screen.findByText("旧回复金额");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("button", { name: "打开聊天助手" })).toHaveFocus();
  await user.keyboard("{Enter}");
  await screen.findByText("当前无权查看");
  expect(screen.queryByText("旧回复金额")).toBeNull();
});

it("后台流恰在重开首个请求期间结束时，重新获取终态历史", async () => {
  const { api, panel, page } = historyPanel();
  const pending = Promise.withResolvers<unknown>(),
    done = Promise.withResolvers<void>();
  api.history.mockResolvedValueOnce(page("原记录")).mockReturnValueOnce(pending.promise);
  api.send.mockImplementation(() => done.promise);
  const view = render(panel(true));
  await screen.findByText("原记录");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "查询" } });
  fireEvent.click(screen.getByRole("button", { name: "发送" }));
  await screen.findByRole("button", { name: "停止生成" });
  view.rerender(panel(false));
  view.rerender(panel(true));
  await waitFor(() => expect(api.history).toHaveBeenCalledTimes(2));
  await act(async () => done.resolve());
  await act(async () => pending.resolve(page("请求开始时的旧记录")));
  await screen.findByText("当前无权查看");
  expect(screen.queryByText("请求开始时的旧记录")).toBeNull();
});

it("个人混合会话重开时先隐藏旧标题，等待服务端重新鉴权", async () => {
  const { api, panel } = historyPanel("personal");
  const id = crypto.randomUUID();
  const list = (title: string) => ({ items: [{ id, title }], total: 1, page: 1, pageSize: 30 });
  const pending = Promise.withResolvers<unknown>();
  api.list.mockResolvedValueOnce(list("旧合同标题")).mockReturnValueOnce(pending.promise);
  const view = render(panel(true));
  await screen.findByText("旧合同标题");
  view.rerender(panel(false));
  view.rerender(panel(true));
  expect(screen.queryByText("旧合同标题")).toBeNull();
  pending.resolve(list("已隐藏标题"));
  await screen.findByText("已隐藏标题");
});

it("引用历史行不执行操作，发送追问仅携带快照和序号", async () => {
  const { api, panel, page } = historyPanel("personal");
  const snapshotId = crypto.randomUUID();
  const record = page("当前可租房间");
  api.history.mockResolvedValueOnce({
    ...record,
    items: [
      {
        ...record.items[0],
        blocks: [{ type: "table", snapshotId, columns: ["房间"], rows: [["甲"], ["乙"]] }],
      },
    ],
  });
  render(panel(true));
  const first = await screen.findByRole("button", { name: "引用第1项" });
  const second = screen.getByRole("button", { name: "引用第2项" });
  expect(first).toHaveTextContent("引用");
  fireEvent.click(first);
  expect(screen.getByTitle("甲")).toBeVisible();
  const group = screen.getByRole("textbox").closest('[data-slot="input-group"]');
  expect(group?.querySelector('[data-align="block-start"]')).toContainElement(
    screen.getByTitle("甲"),
  );
  fireEvent.click(second);
  expect(screen.queryByTitle("甲")).toBeNull();
  expect(screen.getByTitle("乙")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "取消引用" }));
  expect(screen.queryByTitle("乙")).toBeNull();
  fireEvent.click(second);
  expect(api.send).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "查看详情" } });
  fireEvent.click(screen.getByRole("button", { name: "发送" }));
  await waitFor(() => expect(api.send).toHaveBeenCalledOnce());
  expect(api.send.mock.calls[0]?.[0].reference).toEqual({ snapshotId, ordinal: 2 });
  expect(screen.queryByRole("button", { name: "取消引用" })).toBeNull();
});
it("用户消息的复制按钮靠右，复制反馈显示在按钮左侧", async () => {
  const { api, panel, page } = historyPanel();
  const record = page("我的问题");
  api.history.mockResolvedValueOnce({
    ...record,
    items: [{ ...record.items[0], role: "user" }],
  });
  const user = userEvent.setup();
  render(panel(true));
  const copy = await screen.findByRole("button", { name: "复制消息" });
  expect(copy.parentElement).toHaveClass("justify-end");
  await user.click(copy);
  expect(await screen.findByText("已复制")).toHaveClass("order-first");
  expect(await navigator.clipboard.readText()).toBe("我的问题");
});

it("复制可见文字，重新生成只提交来源消息标识", async () => {
  const { api, panel, page } = historyPanel();
  const record = page("已完成的回答");
  api.history.mockResolvedValueOnce({
    ...record,
    items: [{ ...record.items[0], canRegenerate: true }],
  });
  const user = userEvent.setup();
  render(panel(true));
  const copy = await screen.findByRole("button", { name: "复制消息" });
  expect(copy.parentElement).not.toHaveClass("justify-end");
  await user.click(copy);
  expect(await navigator.clipboard.readText()).toBe("已完成的回答");
  await user.click(screen.getByRole("button", { name: "重新生成" }));
  await waitFor(() => expect(api.send).toHaveBeenCalledOnce());
  const payload = api.send.mock.calls[0]?.[0];
  expect(payload.regenerateMessageId).toBe(record.items[0]?.id);
  expect(payload).not.toHaveProperty("text");
  expect(payload).not.toHaveProperty("retryMessageId");
});

it("开发者模式仅对有权限的用户可见，标签与键盘均可切换", async () => {
  const user = userEvent.setup();
  const { panel } = historyPanel("personal");
  const { rerender } = render(panel(true));
  expect(screen.queryByText("开发者模式")).toBeNull();
  rerender(panel(true, true));
  const checkbox = screen.getByRole("checkbox", { name: "开发者模式" });
  await user.click(screen.getByText("开发者模式"));
  expect(checkbox).toBeChecked();
  checkbox.focus();
  await user.keyboard(" ");
  expect(checkbox).not.toBeChecked();
});

it("任务筛选展开时按 Esc 只关闭下拉框，再按 Esc 收起助手", async () => {
  const user = userEvent.setup();
  const { panel, onClose } = historyPanel();
  render(panel(true));
  await user.click(screen.getByRole("button", { name: "任务" }));
  await user.click(screen.getByRole("combobox", { name: "任务状态" }));
  await screen.findByRole("listbox");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  expect(onClose).not.toHaveBeenCalled();
  await user.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalledOnce();
});
