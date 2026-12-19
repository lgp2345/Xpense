import { useQuery } from "@tanstack/react-query";
import type { ChatSpace } from "@xpense/shared";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { AiChatApi } from "@/services/ai-chat-api";

type Props = {
  identity: string;
  space: ChatSpace;
  messageId: string;
  api: Pick<AiChatApi["tasks"], "trace">;
};
export function ChatTracePanel(props: Props) {
  return (
    <TraceToggle key={JSON.stringify([props.identity, props.space, props.messageId])} {...props} />
  );
}
function TraceToggle(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="text-xs text-muted-foreground">
      <Button variant="ghost" size="sm" onClick={() => setOpen(!open)}>
        {open ? "收起调试摘要" : "查看调试摘要"}
      </Button>
      {open && <Summary {...props} />}
    </div>
  );
}
function Summary({ identity, space, messageId, api }: Props) {
  const mount = useId();
  const { data, isError } = useQuery({
    queryKey: ["ai-chat", identity, space, "trace", messageId, mount],
    queryFn: () => api.trace(space, messageId),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (isError) return <>调试摘要不可用</>;
  if (!data) return <>正在加载</>;
  return (
    <div className="break-all">
      <p>追踪 ID {data.traceId ?? "不可用"}</p>
      <p>
        输入 Token {data.inputTokens ?? "不可用"} · 输出 Token {data.outputTokens ?? "不可用"}
      </p>
      {data.calls.length > 0 && (
        <p>
          {data.calls
            .map(
              (call) => `${call.kind} · ${call.durationMs} ms · ${call.failed ? "失败" : "成功"}`,
            )
            .join(" / ")}
        </p>
      )}
    </div>
  );
}
