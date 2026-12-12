import { useQueryClient } from "@tanstack/react-query";
import type { ChatSpace } from "@xpense/shared";
import { MessageSquare } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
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
  session,
  identity,
  space,
}: {
  session: Pick<WebSessionDependency, "aiChatApi" | "chatStreams">;
  identity: string;
  space: ChatSpace;
}) {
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
              key={JSON.stringify([identity, space])}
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
        className="size-11 rounded-full shadow-md"
        onClick={() => {
          if (opened) close();
          else {
            setVisited(true);
            setOpened(true);
          }
        }}
      >
        <MessageSquare />
      </Button>
    </div>
  );
}
