import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ChatSpace } from "@xpense/shared";
import { ChevronLeft, History, MessageSquare, Minus, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useStore } from "zustand";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import type { AiBillingApi } from "@/services/ai-billing-api";
import type { AiChatApi } from "@/services/ai-chat-api";
import type { ChatStreams } from "./chat-streams";
import { ChatThread } from "./chat-thread";
import { DeleteConversation, TaskCenter } from "./task-center";
import { Entitlement, useChatEntitlement } from "./use-chat-entitlement";

export type ChatPanelProps = {
  billing?: { api: AiBillingApi; identity: string };
  canDebug?: boolean;
  space: ChatSpace;
  identity: string;
  api: AiChatApi;
  streams: ChatStreams;
  onClose: () => void;
  visible?: boolean;
};
const labels = { personal: "个人空间", platform: "平台管理", organization: "当前组织" };
export function ChatPanel({
  canDebug,
  billing,
  api,
  streams,
  space,
  identity,
  onClose,
  visible = true,
}: ChatPanelProps) {
  const entitlement = useChatEntitlement(
    { identity: billing?.identity ?? identity, space },
    billing?.api,
  );
  const [debug, setDebug] = useState(false);
  const runs = useStore(streams.store);
  const unread = useStore(streams.unread);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (visible) dialog.current?.focus();
  }, [visible]);
  const [center, setCenter] = useState(false);
  const [selected, select] = useState<string | null>(null),
    [history, setHistory] = useState(false);
  const client = useQueryClient(),
    key = ["ai-chat", identity, space, "conversations"] as const;
  // 标题也可能引用租赁信息。刷新期间保留选中项与草稿，隐藏上次的列表。
  const requiresRecheck = space !== "platform";
  const mount = useId();
  const [view, setView] = useState({ visible, cycle: 0 });
  if (requiresRecheck && view.visible !== visible) setView({ visible, cycle: view.cycle + 1 });
  const list = useInfiniteQuery({
    queryKey: requiresRecheck ? [...key, mount, view.cycle] : key,
    enabled: !requiresRecheck || visible,
    gcTime: requiresRecheck ? 0 : undefined,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => api.list(space, pageParam, signal),
    getNextPageParam: (last) =>
      last.page * last.pageSize < last.total ? last.page + 1 : undefined,
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const firstId = items[0]?.id;
  useEffect(() => {
    if (firstId) select((current) => current ?? firstId);
  }, [firstId]);
  const active = selected ?? firstId;
  const create = useMutation({
    mutationFn: (id: string) => api.create(space, id),
    onSuccess: (thread) => {
      setCenter(false);
      select(thread.id);
      setHistory(false);
      void client.invalidateQueries({ queryKey: key });
    },
  });
  function createConversation() {
    const id = create.isError ? create.variables : crypto.randomUUID();
    create.mutate(id);
  }
  return (
    <Entitlement value={entitlement}>
      <Card
        role="dialog"
        ref={dialog}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
        }}
        aria-label="聊天助手"
        className="h-[min(38rem,calc(100dvh-6rem))] w-[min(27rem,calc(100vw-2rem))] min-w-0 gap-0 overflow-hidden bg-popover py-0 text-popover-foreground shadow-xl"
      >
        <header className="flex items-center gap-2 border-b px-3 py-2">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary">
            <MessageSquare className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold">
              {center
                ? "任务中心"
                : history
                  ? "历史会话"
                  : (items.find((t) => t.id === active)?.title ?? "聊天助手")}
            </h2>
            <p className="text-xs text-muted-foreground">{labels[space]}</p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setCenter(!center);
              setHistory(false);
            }}
          >
            {center ? "返回" : "任务"}
          </Button>
          <Button
            aria-label={history ? "返回对话" : "历史会话"}
            title={history ? "返回对话" : "历史会话"}
            size="icon"
            variant="ghost"
            onClick={() => {
              setCenter(false);
              setHistory(!history);
            }}
          >
            {history ? <ChevronLeft /> : <History />}
          </Button>
          <Button
            aria-label="新建会话"
            title="新建会话"
            size="icon"
            variant="ghost"
            disabled={create.isPending}
            onClick={createConversation}
          >
            <Plus />
          </Button>
          <Button aria-label="收起" title="收起" size="icon" variant="ghost" onClick={onClose}>
            <Minus />
          </Button>
        </header>
        {canDebug && (
          <Label className="w-fit px-3 py-2 text-xs">
            <Checkbox checked={debug} onCheckedChange={setDebug} />
            开发者模式
          </Label>
        )}
        {create.isError && (
          <Alert variant="destructive" className="mx-3 my-2 w-auto">
            <AlertDescription>创建失败，请重试。</AlertDescription>
          </Alert>
        )}
        {list.isError && (
          <Alert variant="destructive" className="mx-3 my-2 w-auto">
            <AlertDescription className="flex items-center justify-between gap-2">
              会话列表加载失败
              <Button size="sm" variant="link" onClick={() => void list.refetch()}>
                重试
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {center ? (
          <TaskCenter
            api={api.tasks}
            prefix={["ai-chat", identity, space]}
            ids={items.map((t) => t.id)}
            open={(id) => {
              select(id);
              setCenter(false);
            }}
          />
        ) : history ? (
          <ScrollArea className="min-h-0 flex-1 p-2">
            {items.map((t) => (
              <div className="flex items-center" key={t.id}>
                <Button
                  aria-label={t.title}
                  variant={t.id === active ? "secondary" : "ghost"}
                  className="min-w-0 flex-1 justify-start"
                  onClick={() => {
                    select(t.id);
                    setHistory(false);
                  }}
                >
                  <MessageSquare />
                  <span className="truncate">{t.title}</span>
                  {runs[JSON.stringify([key[0], identity, space, t.id])]?.running
                    ? "生成中"
                    : unread[JSON.stringify([key[0], identity, space, t.id])]
                      ? "未读"
                      : null}
                </Button>
                <DeleteConversation
                  api={api.tasks}
                  id={t.id}
                  space={space}
                  done={() => {
                    entitlement.refresh?.();
                    if (active === t.id) select(items.find((i) => i.id !== t.id)?.id ?? null);
                    void list.refetch();
                  }}
                />
              </div>
            ))}
            {!list.isError && !items.length && (
              <Empty className="p-4">
                {list.isPending ? (
                  <Spinner aria-label="正在加载历史会话" />
                ) : (
                  <EmptyTitle className="text-sm">暂无历史会话</EmptyTitle>
                )}
              </Empty>
            )}
            {list.hasNextPage && (
              <Button
                variant="link"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                更多会话
              </Button>
            )}
          </ScrollArea>
        ) : active ? (
          <ChatThread
            debug={canDebug && debug && visible}
            key={JSON.stringify([identity, space, active])}
            visible={visible}
            api={api}
            streams={streams}
            identity={identity}
            space={space}
            conversationId={active}
          />
        ) : list.isError ? null : (
          <Empty className="p-5">
            {list.isPending ? (
              <Spinner aria-label="正在加载会话" />
            ) : (
              <>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <MessageSquare />
                  </EmptyMedia>
                  <EmptyTitle>还没有会话</EmptyTitle>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    variant="outline"
                    disabled={create.isPending}
                    onClick={createConversation}
                  >
                    <Plus />
                    开始对话
                  </Button>
                </EmptyContent>
              </>
            )}
          </Empty>
        )}
      </Card>
    </Entitlement>
  );
}
