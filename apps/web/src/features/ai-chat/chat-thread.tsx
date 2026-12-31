import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type { ChatMessage, ChatSpace } from "@xpense/shared";
import { MessageCircleDashed, Reply, RotateCcw, X } from "lucide-react";
import { useContext, useEffect, useId, useState } from "react";
import { useStore } from "zustand";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ChatMessageBubble } from "@/components/ui/chat-message";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScroller,
} from "@/components/ui/message-scroller";
import { Spinner } from "@/components/ui/spinner";
import type { AiChatApi } from "@/services/ai-chat-api";
import { ChatBlockView, type ChatReference, type ChatSelection } from "./chat-block";
import { ChatComposer } from "./chat-composer";
import { ChatMessageActions } from "./chat-message-actions";
import type { ChatStreams } from "./chat-streams";
import { ChatTracePanel } from "./chat-trace-panel";
import { ConversationTasks } from "./conversation-tasks";
import { Entitlement } from "./use-chat-entitlement";

type Props = {
  debug?: boolean;
  visible: boolean;
  identity: string;
  space: ChatSpace;
  conversationId: string;
  api: AiChatApi;
  streams: ChatStreams;
};
export function ChatThread(props: Props) {
  return (
    <MessageScrollerProvider autoScroll scrollEdgeThreshold={40}>
      <ChatThreadContent {...props} />
    </MessageScrollerProvider>
  );
}

function ChatThreadContent({
  debug,
  visible,
  identity,
  space,
  conversationId,
  api,
  streams,
}: Props) {
  const { scrollToEnd } = useMessageScroller();
  const client = useQueryClient(),
    prefix = ["ai-chat", identity, space],
    key = JSON.stringify([...prefix, conversationId]);
  const [stopError, setStopError] = useState(false);
  const unread = useStore(streams.unread, (s) => s[key]);
  useEffect(() => {
    if (visible && unread) streams.unread.setState({ [key]: false });
  }, [visible, unread, streams, key]);
  const run = useStore(streams.store, (s) => s[key]);
  // 个人会话也可能含租赁数据，重开时只展示本次鉴权后的历史。
  const requiresRecheck = space !== "platform";
  const mount = useId();
  // 在渲染历史前切换查询键，避免重开首帧读取旧缓存。输入框保持挂载以保留草稿。
  const [selection, setSelection] = useState<ChatSelection>();
  const [view, setView] = useState({ visible, cycle: 0, requestId: "" });
  if (requiresRecheck && view.visible !== visible) {
    setSelection(undefined);
    setView({ visible, cycle: view.cycle + 1, requestId: "" });
  }
  const local = !requiresRecheck || run?.requestId === view.requestId;
  const history = useInfiniteQuery({
    queryKey: [
      ...prefix,
      "messages",
      conversationId,
      ...(requiresRecheck ? [mount, view.cycle] : []),
    ],
    enabled: !requiresRecheck || visible,
    gcTime: requiresRecheck ? 0 : undefined,
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) => api.history(space, conversationId, pageParam, signal),
    getNextPageParam: (last) => last.beforeSequence ?? undefined,
    refetchInterval: (q) =>
      !(local && run?.running) &&
      (q.state.data?.pages[0]?.items.at(-1)?.status === "generating" || run?.running)
        ? 1000
        : false,
  });
  const saved =
    requiresRecheck && !history.isSuccess
      ? []
      : (history.data?.pages
          .slice()
          .reverse()
          .flatMap((p) => p.items) ?? []);
  const last = saved.at(-1);
  const persisted =
    run && saved.find((m) => m.role === "assistant" && m.clientRequestId === run.requestId);
  const canResend = run && !run.messageId && !run.running && !run.content;
  const showRun =
    run &&
    (!persisted || persisted.status === "generating") &&
    (!requiresRecheck ||
      (visible &&
        history.isSuccess &&
        persisted?.content !== "当前无权查看" &&
        (canResend || (local && run.running))));
  useEffect(() => {
    if (run && !run.running && !showRun && history.isSuccess) streams.forget(key);
  }, [run, showRun, streams, key, history.isSuccess]);
  const rows: ChatMessage[] = showRun ? saved.filter((m) => m.id !== run.messageId) : [...saved];
  if (showRun) {
    if (
      run.question &&
      !saved.some((m) => m.role === "user" && m.clientRequestId === run.requestId)
    )
      rows.push({
        id: run.requestId,
        clientRequestId: run.requestId,
        sequence: 0,
        role: "user",
        content: run.question,
        status: "completed",
      });
    rows.push({
      id: run.messageId ?? "pending",
      clientRequestId: run.requestId,
      sequence: 0,
      role: "assistant",
      content: run.content,
      status: run.status,
    });
  }
  const busy = run?.running || last?.status === "generating";
  const { blocked, refresh } = useContext(Entitlement);
  const canSend = !blocked && !busy && history.isSuccess;
  function send(
    value:
      | { text: string; reference?: ChatReference }
      | { retryMessageId: string }
      | { regenerateMessageId: string },
    requestId: string = crypto.randomUUID(),
  ) {
    if (!canSend) return;
    setStopError(false);
    if (requiresRecheck) setView({ ...view, requestId });
    scrollToEnd({ behavior: "instant" });

    void streams.start(
      key,
      "text" in value ? value.text : "",
      (signal, emit) =>
        api.send({ ...value, clientRequestId: requestId, conversationId, space }, signal, emit),
      async () => {
        refresh?.();
        // 首次历史请求尚未完成时，直接失效会复用生成结束前的请求。
        if (requiresRecheck)
          await client.cancelQueries({ queryKey: [...prefix, "messages", conversationId] });
        await client.invalidateQueries({ queryKey: prefix });
      },
      requestId,
    );
  }
  return (
    <>
      <MessageScroller className="flex-1 bg-background">
        <MessageScrollerViewport aria-label="对话记录" aria-busy={Boolean(busy)}>
          <MessageScrollerContent className="px-4 py-5 sm:px-6">
            {history.hasNextPage && (
              <MessageScrollerItem className="text-center">
                <Button
                  variant="link"
                  disabled={history.isFetchingNextPage}
                  onClick={() => void history.fetchNextPage()}
                >
                  加载更早消息
                </Button>
              </MessageScrollerItem>
            )}
            {history.isError && (
              <MessageScrollerItem>
                <Alert variant="destructive">
                  <AlertDescription className="flex items-center justify-between gap-2">
                    历史消息加载失败
                    <Button variant="link" onClick={() => void history.refetch()}>
                      重试
                    </Button>
                  </AlertDescription>
                </Alert>
              </MessageScrollerItem>
            )}
            {history.isPending ? (
              <MessageScrollerItem className="flex justify-center">
                <Spinner aria-label="正在加载消息" />
              </MessageScrollerItem>
            ) : (
              !rows.length &&
              !history.isError && (
                <MessageScrollerItem className="my-auto">
                  <Empty className="px-2 py-4">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <MessageCircleDashed />
                      </EmptyMedia>
                      <EmptyTitle>有什么可以帮你？</EmptyTitle>
                      <EmptyDescription>发送第一条消息，开始对话。</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </MessageScrollerItem>
              )
            )}
            {rows.map((message) => {
              const itemId = `${message.role}:${message.clientRequestId}`;
              return (
                <MessageScrollerItem
                  key={itemId}
                  messageId={itemId}
                  scrollAnchor={message.role === "user"}
                >
                  <ChatMessageBubble
                    author={message.role}
                    content={message.content}
                    status={message.status}
                  />
                  {message.blocks?.map((block, i) => (
                    <ChatBlockView
                      key={
                        "snapshotId" in block && block.snapshotId
                          ? block.snapshotId
                          : `${message.id}-${i}`
                      }
                      block={block}
                      onSelect={setSelection}
                    />
                  ))}
                  {debug && message.role === "assistant" && message.status === "completed" && (
                    <ChatTracePanel
                      key={message.id}
                      identity={identity}
                      api={api.tasks}
                      space={space}
                      messageId={message.id}
                    />
                  )}
                  <ChatMessageActions
                    blocked={!!blocked}
                    message={message}
                    disabled={!canSend}
                    onRegenerate={() => send({ regenerateMessageId: message.id })}
                  />
                </MessageScrollerItem>
              );
            })}
            {run?.error && showRun && (
              <MessageScrollerItem>
                <Alert variant="destructive">
                  <AlertDescription>{run.error}</AlertDescription>
                </Alert>
              </MessageScrollerItem>
            )}
            {!blocked &&
              !busy &&
              last &&
              !last.sourceMessageId &&
              (last.status === "failed" || last.status === "interrupted") && (
                <MessageScrollerItem>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => send({ retryMessageId: last.id })}
                  >
                    <RotateCcw />
                    重试回复
                  </Button>
                </MessageScrollerItem>
              )}
            {!blocked && !busy && showRun && run.question && !run.messageId && (
              <MessageScrollerItem>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => send({ text: run.question }, run.requestId)}
                >
                  重新发送
                </Button>
              </MessageScrollerItem>
            )}
            {visible && history.isSuccess && space !== "platform" && (
              <ConversationTasks api={api.tasks} prefix={prefix} conversationId={conversationId} />
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton
          behavior="instant"
          variant="outline"
          className="size-8 rounded-full shadow-sm motion-reduce:transition-none data-[active=false]:invisible"
          aria-label="回到最新消息"
          title="回到最新消息"
        />
      </MessageScroller>
      {selection && (
        <div className="mx-4 flex min-w-0 shrink-0 items-center gap-2 rounded-md bg-muted py-1 ps-3 pe-1 text-muted-foreground text-sm sm:mx-6">
          <Reply className="size-4 shrink-0" aria-hidden="true" />
          <span role="status" className="min-w-0 flex-1 truncate" title={selection.label}>
            <span className="sr-only">已引用</span>
            {selection.label}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="取消引用"
            title="取消引用"
            onClick={() => setSelection(undefined)}
          >
            <X />
          </Button>
        </div>
      )}
      {stopError && busy && <Alert variant="destructive">停止失败，请重试</Alert>}
      <ChatComposer
        draft={streams.drafts.get(key)}
        onDraft={(text) => {
          if (text) streams.drafts.set(key, text);
          else streams.drafts.delete(key);
        }}
        disabledReason={
          busy
            ? "请等待当前回复完成"
            : history.isError
              ? "请先重新加载历史消息"
              : history.isPending
                ? "正在加载历史消息"
                : blocked
        }
        running={Boolean(run?.running)}
        onSend={(text) => {
          send({ text, ...(selection ? { reference: selection.reference } : {}) });
          setSelection(undefined);
        }}
        onStop={() => {
          setStopError(false);
          void streams
            .stop(key, (id) => api.stop(space, conversationId, id))
            .catch(() => setStopError(true));
        }}
      />
    </>
  );
}
