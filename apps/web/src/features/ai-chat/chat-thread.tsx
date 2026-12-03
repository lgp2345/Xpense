import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type { ChatMessage, ChatSpace } from "@xpense/shared";
import { MessageCircleDashed, RotateCcw } from "lucide-react";
import { useEffect } from "react";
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
import { ChatComposer } from "./chat-composer";
import type { ChatStreams } from "./chat-streams";

type Props = {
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

function ChatThreadContent({ identity, space, conversationId, api, streams }: Props) {
  const { scrollToEnd } = useMessageScroller();
  const client = useQueryClient(),
    prefix = ["ai-chat", identity, space],
    key = JSON.stringify([...prefix, conversationId]);
  const run = useStore(streams.store, (s) => s[key]);
  const history = useInfiniteQuery({
    queryKey: [...prefix, "messages", conversationId],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) => api.history(space, conversationId, pageParam, signal),
    getNextPageParam: (last) => last.beforeSequence ?? undefined,
    refetchInterval: (q) =>
      !run?.running && q.state.data?.pages[0]?.items.at(-1)?.status === "generating" ? 1000 : false,
  });
  const saved =
    history.data?.pages
      .slice()
      .reverse()
      .flatMap((p) => p.items) ?? [];
  const last = saved.at(-1);
  const showRun =
    run &&
    (run.running ||
      !saved.some(
        (m) =>
          m.role === "assistant" &&
          m.clientRequestId === run.requestId &&
          m.status !== "generating",
      ));
  useEffect(() => {
    if (run && !showRun) streams.forget(key);
  }, [run, showRun, streams, key]);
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
  const canSend = !busy && history.isSuccess;
  function send(
    value: { text: string } | { retryMessageId: string },
    requestId: string = crypto.randomUUID(),
  ) {
    if (!canSend) return;
    scrollToEnd({ behavior: "instant" });

    void streams.start(
      key,
      "text" in value ? value.text : "",
      (signal, emit) =>
        api.send({ ...value, clientRequestId: requestId, conversationId, space }, signal, emit),
      () => client.invalidateQueries({ queryKey: prefix }),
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
            {!busy && last && (last.status === "failed" || last.status === "interrupted") && (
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
            {!busy && showRun && run.question && !run.messageId && (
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
      <ChatComposer
        disabledReason={
          busy
            ? "请等待当前回复完成"
            : history.isError
              ? "请先重新加载历史消息"
              : history.isPending
                ? "正在加载历史消息"
                : undefined
        }
        running={Boolean(run?.running)}
        onSend={(text) => send({ text })}
        onStop={() => streams.stop(key)}
      />
    </>
  );
}
