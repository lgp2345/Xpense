import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ChatSpace } from "@xpense/shared";
import { MessageSquare } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import type { WebSessionDependency } from "@/services/web-session";

const Panel = lazy(() => import("./chat-panel").then((m) => ({ default: m.ChatPanel })));
export function pageChatSpace(path: string, accessScope: string | null): ChatSpace {
  if (path.startsWith("/platform/") || /^\/system\/menu-reset\/?$/.test(path)) return "platform";
  if (/^\/(personal|account)(\/|$)/.test(path)) return "personal";
  return accessScope === "platform" ? "platform" : "organization";
}
export function ChatLauncher({
  canDebug,
  billing,
  session,
  identity,
  space,
}: {
  billing?: { api: WebSessionDependency["aiBillingApi"]; identity: string };
  canDebug?: boolean;
  session: Pick<WebSessionDependency, "aiChatApi" | "chatStreams">;
  identity: string;
  space: ChatSpace;
}) {
  const busy = useStore(session.chatStreams.store, (s) =>
    Object.values(s).some((run) => run.running),
  );
  const unread = useStore(session.chatStreams.unread, (s) => Object.values(s).some(Boolean));
  const [opened, setOpened] = useState(false),
    [visited, setVisited] = useState(false);
  const button = useRef<HTMLButtonElement>(null),
    queryClient = useQueryClient();
  useEffect(
    () => () => {
      session.chatStreams.clear();
      queryClient.removeQueries({ queryKey: ["ai-chat", identity] });
    },
    [identity, queryClient, session.chatStreams],
  );
  const count = useQuery({
    queryKey: ["ai-chat", identity, space, "task-count"],
    enabled: visited,
    queryFn: async () =>
      (await session.aiChatApi.tasks.list()).filter((t) =>
        ["draft", "pending", "queued"].includes(t.status),
      ).length,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  }).data;
  function close() {
    setOpened(false);
    button.current?.focus();
  }
  return (
    <div className="fixed end-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-2 sm:end-6 sm:bottom-6">
      {visited && (
        <div hidden={!opened} className="max-w-[calc(100vw-2rem)]">
          <Suspense
            fallback={
              <Card role="status" className="flex-row items-center gap-2 bg-popover p-3 text-sm">
                <Spinner role="presentation" aria-hidden="true" />
                正在打开会话…
              </Card>
            }
          >
            <Panel
              billing={space === "platform" ? undefined : billing}
              canDebug={canDebug}
              key={JSON.stringify([identity, space, canDebug])}
              visible={opened}
              api={session.aiChatApi}
              streams={session.chatStreams}
              identity={identity}
              space={space}
              onClose={close}
            />
          </Suspense>
        </div>
      )}
      <Button
        ref={button}
        type="button"
        aria-expanded={opened}
        aria-label={opened ? "收起聊天助手" : "打开聊天助手"}
        title={opened ? "收起聊天助手" : "打开聊天助手"}
        className="relative size-11 rounded-full shadow-md"
        onClick={() => {
          if (opened) close();
          else {
            setVisited(true);
            setOpened(true);
          }
        }}
      >
        <MessageSquare />
        {!!count && (
          <span
            aria-live="polite"
            className="absolute -start-1 -top-1 rounded-full bg-primary px-1 text-xs text-primary-foreground"
          >
            {count}
          </span>
        )}
        {(busy || unread) && (
          <span
            role="status"
            className="absolute -end-1 -top-1 size-3 rounded-full border-2 border-background bg-primary"
          >
            <span className="sr-only">{busy ? "正在生成" : "有未读回复"}</span>
          </span>
        )}
      </Button>
    </div>
  );
}
